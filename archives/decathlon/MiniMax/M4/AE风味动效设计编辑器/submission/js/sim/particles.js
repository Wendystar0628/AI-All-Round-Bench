/* 粒子系统：多发射器（点 / 曲线 / 几何表面）、力场、碰撞、次级发射、拖尾。
   模拟是步进索引的纯函数：同一时刻的结果确定，可直接跳转、倒放；多次取样不会重复触发事件。 */
(function () {
  'use strict';
  const FM = window.FM, U = FM.U, M = FM.M, E = FM.E, N = FM.N, F = FM.F, Mesh = FM.Mesh;
  const S = FM.S = {};
  const V = U.v3;
  const SNAP = 16;

  function rnd(o) { // mulberry32，状态显式保存以便快照
    o.s = (o.s + 0x6D2B79F5) | 0;
    let t = Math.imul(o.s ^ (o.s >>> 15), 1 | o.s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  function State(max, H) {
    this.max = max; this.H = H; this.n = 0; this.step = 0; this.nextId = 1;
    this.p = new Float32Array(max * 3); this.v = new Float32Array(max * 3);
    this.age = new Float32Array(max); this.life = new Float32Array(max); this.size0 = new Float32Array(max);
    this.seed = new Float32Array(max); this.flags = new Uint8Array(max); this.hit = new Float32Array(max);
    this.em = new Uint8Array(max); this.id = new Uint32Array(max);
    this.hist = new Float32Array(max * H * 3); this.hh = new Int32Array(max); this.hc = new Int32Array(max);
    this.rng = {}; this.acc = {};
  }
  State.prototype.clone = function () {
    const c = new State(this.max, this.H), n = this.n;
    c.n = n; c.step = this.step; c.nextId = this.nextId;
    c.p.set(this.p.subarray(0, n * 3)); c.v.set(this.v.subarray(0, n * 3));
    c.age.set(this.age.subarray(0, n)); c.life.set(this.life.subarray(0, n)); c.size0.set(this.size0.subarray(0, n));
    c.seed.set(this.seed.subarray(0, n)); c.flags.set(this.flags.subarray(0, n)); c.hit.set(this.hit.subarray(0, n));
    c.em.set(this.em.subarray(0, n)); c.id.set(this.id.subarray(0, n));
    c.hist.set(this.hist.subarray(0, n * this.H * 3)); c.hh.set(this.hh.subarray(0, n)); c.hc.set(this.hc.subarray(0, n));
    c.rng = JSON.parse(JSON.stringify(this.rng)); c.acc = JSON.parse(JSON.stringify(this.acc));
    return c;
  };
  State.prototype.kill = function (k) {
    const l = --this.n;
    if (k === l) return;
    const H = this.H;
    this.p.copyWithin(k * 3, l * 3, l * 3 + 3); this.v.copyWithin(k * 3, l * 3, l * 3 + 3);
    this.age[k] = this.age[l]; this.life[k] = this.life[l]; this.size0[k] = this.size0[l]; this.seed[k] = this.seed[l];
    this.flags[k] = this.flags[l]; this.hit[k] = this.hit[l]; this.em[k] = this.em[l]; this.id[k] = this.id[l];
    if (H) { this.hist.copyWithin(k * H * 3, l * H * 3, l * H * 3 + H * 3); this.hh[k] = this.hh[l]; this.hc[k] = this.hc[l]; }
  };
  State.prototype.add = function (x, y, z, vx, vy, vz, life, size, seed, em, flag) {
    if (this.n >= this.max) return -1;
    const k = this.n++;
    this.p[k * 3] = x; this.p[k * 3 + 1] = y; this.p[k * 3 + 2] = z; this.v[k * 3] = vx; this.v[k * 3 + 1] = vy; this.v[k * 3 + 2] = vz;
    this.age[k] = 0; this.life[k] = life; this.size0[k] = size; this.seed[k] = seed; this.flags[k] = flag || 0; this.hit[k] = 0; this.em[k] = em; this.id[k] = this.nextId++;
    this.hh[k] = 0; this.hc[k] = 0;
    return k;
  };

  // ---------------- 缓存 ----------------
  function simSig(comp, layer) {
    const P = layer.particles;
    const geo = comp.layers.filter((l) => l.type === 'geometry' || l.type === 'text' || l.type === 'shape').map((l) => [l.id, l.transform, l.parentId, l.enabled, l.inPoint, l.outPoint, l.threeD]);
    return U.strHash(JSON.stringify([P, comp.fields, comp.nodeGraph, geo, layer.transform, layer.enabled, layer.inPoint, layer.outPoint]));
  }
  S.caches = new Map();
  S.clear = () => S.caches.clear();
  S.getCache = function (project, comp, layer) {
    const sig = simSig(comp, layer);
    let c = S.caches.get(layer.id);
    if (c && c.sig === sig && c.comp === comp && c.project === project) return c;
    c = new SimCache(project, comp, layer, sig);
    S.caches.set(layer.id, c);
    if (S.caches.size > 24) S.caches.delete(S.caches.keys().next().value);
    return c;
  };

  function SimCache(project, comp, layer, sig) {
    this.project = project; this.comp = comp; this.layer = layer; this.sig = sig;
    const P = layer.particles;
    this.rate = Math.max(30, Math.min(480, P.simRate || 120));
    this.max = Math.max(16, Math.min(60000, P.maxParticles || 5000));
    this.stride = 2;
    this.H = P.trail && P.trail.enabled ? Math.max(2, Math.min(64, Math.round((E.keyValueAt(P.trail.length, 0) || 0.2) * this.rate / this.stride))) : 0;
    this.snaps = new Map(); this.cur = null; this.envs = new Map(); this.dt = 1 / this.rate;
    let first = Infinity;
    for (const em of P.emitters) { const t = em.enabled === false ? Infinity : (em.startTime.keys.length ? em.startTime.keys[0].t : em.startTime.value); first = Math.min(first, t || 0); }
    this.firstStep = isFinite(first) ? Math.floor(Math.max(0, first) * this.rate) : 0;
  }
  SimCache.prototype.envAt = function (step) {
    let env = this.envs.get(step);
    if (env) return env;
    env = buildEnv(this, step / this.rate);
    this.envs.set(step, env);
    if (this.envs.size > 6) this.envs.delete(this.envs.keys().next().value);
    return env;
  };
  SimCache.prototype.stateAt = function (step) {
    if (step < this.firstStep) { const e = new State(this.max, this.H); e.step = step; return e; }
    if (this.cur && this.cur.step === step) return this.cur;
    if (!this.cur || this.cur.step > step || this.cur.step < this.firstStep) {
      let s = Math.floor(step / SNAP) * SNAP;
      if (s < this.firstStep) s = this.firstStep;
      while (s > this.firstStep && !this.snaps.has(s)) s -= SNAP;
      const st = this.snaps.has(s) ? this.snaps.get(s).clone() : new State(this.max, this.H);
      st.step = s;
      this.cur = st;
    }
    while (this.cur.step < step) this.advance(this.cur);
    return this.cur;
  };
  SimCache.prototype.advance = function (st) {
    const env = this.envAt(st.step), prev = st.step > this.firstStep ? this.envAt(st.step - 1) : null;
    simStep(this, st, env, prev);
    st.step++;
    if (st.step % SNAP === 0) this.snaps.set(st.step, st.clone());
  };

  // ---------------- 环境：某一步的发射源 / 力 / 碰撞体 ----------------
  function buildEnv(cache, t) {
    const project = cache.project, comp = cache.comp, layer = cache.layer, P = layer.particles;
    const ctx = E.context(project, comp.id, t);
    const W = E.worldMatrix(ctx, layer);
    const env = { t: t, ctx: ctx, emitters: [], fields: [], attractors: [], colliders: [], gravity: E.val(ctx, layer, P.gravity).slice(), wind: E.val(ctx, layer, P.wind).slice() };
    P.emitters.forEach((em, i) => {
      const e = {
        index: i, enabled: em.enabled !== false, src: em.source.type,
        rate: Math.max(0, E.val(ctx, layer, em.rate)), start: E.val(ctx, layer, em.startTime), end: E.val(ctx, layer, em.endTime),
        life: Math.max(0.01, E.val(ctx, layer, em.life)), lifeRandom: U.clamp(E.val(ctx, layer, em.lifeRandom), 0, 1),
        speed: E.val(ctx, layer, em.speed), speedRandom: E.val(ctx, layer, em.speedRandom), spread: Math.tan(U.clamp(E.val(ctx, layer, em.spread), 0, 180) * U.DEG),
        dir: V.norm(U.m4.td(W, E.val(ctx, layer, em.direction))), inherit: E.val(ctx, layer, em.inherit), drag: Math.max(0, E.val(ctx, layer, em.drag)),
        sizeStart: E.val(ctx, layer, em.sizeStart), seed: Math.round(E.val(ctx, layer, em.seed)),
        region: em.region && em.region.enabled ? { c: U.m4.tp3(W, E.val(ctx, layer, em.region.center)), r: E.val(ctx, layer, em.region.radius) } : null,
        mesh: null, contours: null, cum: null, total: 0, pos: [0, 0, 0], radius: 0,
      };
      if (em.source.type === 'geo' && em.source.nodeId) {
        const node = comp.nodeGraph.nodes.find((n) => n.id === em.source.nodeId);
        const g = node ? N.boundGeo(ctx, comp, node, layer) : null;
        if (g && g.kind === 'mesh') { e.mesh = g.mesh; e.cum = new Float64Array(g.mesh.idx.length / 3); let acc = 0; for (let f = 0; f < e.cum.length; f++) { acc += N.triArea(g.mesh.pos, g.mesh.idx[f * 3] * 3, g.mesh.idx[f * 3 + 1] * 3, g.mesh.idx[f * 3 + 2] * 3); e.cum[f] = acc; } e.total = acc; }
      } else if (em.source.type === 'path' && em.source.nodeId) {
        const node = comp.nodeGraph.nodes.find((n) => n.id === em.source.nodeId);
        const g = node ? N.boundGeo(ctx, comp, node, layer) : null;
        if (g && g.contours) { e.contours = g.contours.map((c) => ({ pts: c.pts.map((q) => U.m4.tp3(W, [q[0], q[1], 0])), closed: c.closed })); e.cum = e.contours.map((c) => G_len(c)); e.total = e.cum.reduce((a, b) => a + b, 0); }
      } else {
        e.pos = U.m4.tp3(W, E.val(ctx, layer, em.source.position)); e.radius = Math.max(0, E.val(ctx, layer, em.source.radius));
      }
      env.emitters.push(e);
    });
    for (const id of P.fields || []) { const f = comp.fields.find((x) => x.id === id); if (f) env.fields.push(E.fieldState(ctx, f)); }
    for (const a of P.attractors || []) env.attractors.push({ pos: U.m4.tp3(W, E.val(ctx, layer, a.position)), strength: E.val(ctx, layer, a.strength), radius: Math.max(1, E.val(ctx, layer, a.radius)) });
    for (const c of P.colliders || []) {
      const node = comp.nodeGraph.nodes.find((n) => n.id === c.nodeId);
      const g = node ? N.boundGeo(ctx, comp, node, layer) : null;
      if (!g || g.kind !== 'mesh' || !g.mesh.idx.length) continue;
      const col = {
        mesh: g.mesh, bvh: null, bounce: U.clamp(E.val(ctx, layer, c.bounce), 0, 1.5), friction: U.clamp(E.val(ctx, layer, c.friction), 0, 1),
        hitMix: U.clamp(E.val(ctx, layer, c.hitColorMix), 0, 1), hitLife: E.val(ctx, layer, c.hitLife), hitColor: E.val(ctx, layer, c.hitColor).slice(),
        sec: c.secondary && c.secondary.enabled ? { count: Math.max(0, Math.round(E.val(ctx, layer, c.secondary.count))), speed: E.val(ctx, layer, c.secondary.speed), life: E.val(ctx, layer, c.secondary.life), size: E.val(ctx, layer, c.secondary.size) } : null,
        rng: { s: (U.strHash(c.id || 'col') | 0) },
      };
      env.colliders.push(col);
    }
    return env;
  }
  function G_len(c) { let s = 0; const p = c.pts; for (let i = 0; i + 1 < p.length; i++) s += Math.hypot(p[i + 1][0] - p[i][0], p[i + 1][1] - p[i][1], p[i + 1][2] - p[i][2]); if (c.closed && p.length > 2) s += Math.hypot(p[0][0] - p[p.length - 1][0], p[0][1] - p[p.length - 1][1], p[0][2] - p[p.length - 1][2]); return s; }

  // ---------------- 单步 ----------------
  function randUnit(o, out) {
    const z = rnd(o) * 2 - 1, a = rnd(o) * Math.PI * 2, r = Math.sqrt(Math.max(0, 1 - z * z));
    out[0] = r * Math.cos(a); out[1] = r * Math.sin(a); out[2] = z; return out;
  }
  const _u = [0, 0, 0];
  function spawn(cache, st, env, prev, ei, secondary, origin, normal, baseVel) {
    const e = env.emitters[ei];
    if (!e || st.n >= st.max) return -1;
    const o = st.rng[ei] || (st.rng[ei] = { s: (e.seed * 2654435761 + ei * 97) | 0 });
    let px, py, pz, nx, ny, nz, svx = 0, svy = 0, svz = 0;
    if (secondary) { px = origin[0]; py = origin[1]; pz = origin[2]; nx = normal[0]; ny = normal[1]; nz = normal[2]; }
    else if (e.mesh && e.total > 0) {
      let ok = false;
      for (let tries = 0; tries < 4 && !ok; tries++) {
        const r = rnd(o) * e.total; let lo = 0, hi = e.cum.length - 1;
        while (lo < hi) { const mid = (lo + hi) >> 1; if (e.cum[mid] < r) lo = mid + 1; else hi = mid; }
        const m = e.mesh, a = m.idx[lo * 3] * 3, b = m.idx[lo * 3 + 1] * 3, c = m.idx[lo * 3 + 2] * 3;
        let u = rnd(o), v = rnd(o); if (u + v > 1) { u = 1 - u; v = 1 - v; }
        const w = 1 - u - v;
        px = m.pos[a] * w + m.pos[b] * u + m.pos[c] * v; py = m.pos[a + 1] * w + m.pos[b + 1] * u + m.pos[c + 1] * v; pz = m.pos[a + 2] * w + m.pos[b + 2] * u + m.pos[c + 2] * v;
        nx = m.nrm[a] * w + m.nrm[b] * u + m.nrm[c] * v; ny = m.nrm[a + 1] * w + m.nrm[b + 1] * u + m.nrm[c + 1] * v; nz = m.nrm[a + 2] * w + m.nrm[b + 2] * u + m.nrm[c + 2] * v;
        const pm = prev && prev.emitters[ei] && prev.emitters[ei].mesh;
        if (pm && pm.idx === m.idx) {
          svx = (m.pos[a] - pm.pos[a] + m.pos[b] - pm.pos[b] + m.pos[c] - pm.pos[c]) / (3 * cache.dt);
          svy = (m.pos[a + 1] - pm.pos[a + 1] + m.pos[b + 1] - pm.pos[b + 1] + m.pos[c + 1] - pm.pos[c + 1]) / (3 * cache.dt);
          svz = (m.pos[a + 2] - pm.pos[a + 2] + m.pos[b + 2] - pm.pos[b + 2] + m.pos[c + 2] - pm.pos[c + 2]) / (3 * cache.dt);
        }
        ok = !e.region || Math.hypot(px - e.region.c[0], py - e.region.c[1], pz - e.region.c[2]) <= e.region.r;
      }
      if (!ok) return -1;
    } else if (e.contours && e.total > 0) {
      let r = rnd(o) * e.total, ci = 0;
      while (ci < e.cum.length - 1 && r > e.cum[ci]) { r -= e.cum[ci]; ci++; }
      const c = e.contours[ci], segs = c.closed ? c.pts.length : c.pts.length - 1;
      let acc = 0, si = 0;
      for (; si < segs; si++) { const a = c.pts[si], b = c.pts[(si + 1) % c.pts.length], l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]); if (acc + l >= r || si === segs - 1) { const f = l > 1e-9 ? U.clamp((r - acc) / l, 0, 1) : 0; px = a[0] + (b[0] - a[0]) * f; py = a[1] + (b[1] - a[1]) * f; pz = a[2] + (b[2] - a[2]) * f; break; } acc += l; }
      nx = e.dir[0]; ny = e.dir[1]; nz = e.dir[2];
    } else {
      randUnit(o, _u);
      px = e.pos[0] + _u[0] * e.radius * rnd(o); py = e.pos[1] + _u[1] * e.radius * rnd(o); pz = e.pos[2] + _u[2] * e.radius * rnd(o);
      nx = e.dir[0]; ny = e.dir[1]; nz = e.dir[2];
    }
    const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
    randUnit(o, _u);
    let dx = nx + _u[0] * e.spread, dy = ny + _u[1] * e.spread, dz = nz + _u[2] * e.spread;
    const dl = Math.hypot(dx, dy, dz) || 1; dx /= dl; dy /= dl; dz /= dl;
    const sp = (secondary ? secondary.speed : e.speed) * (1 + (rnd(o) - 0.5) * 2 * e.speedRandom);
    const life = (secondary ? secondary.life : e.life) * (1 - rnd(o) * e.lifeRandom), seed = rnd(o);
    if (secondary) {
      const k = st.add(px, py, pz, baseVel[0] * 0.3 + dx * sp, baseVel[1] * 0.3 + dy * sp, baseVel[2] * 0.3 + dz * sp, life * (0.5 + rnd(o) * 0.5), e.sizeStart * secondary.size, seed, ei, 1);
      return k;
    }
    return st.add(px, py, pz, dx * sp + svx * e.inherit, dy * sp + svy * e.inherit, dz * sp + svz * e.inherit, life, e.sizeStart, seed, ei, 0);
  }

  function simStep(cache, st, env, prev) {
    const dt = 1 / cache.rate, P = cache.layer.particles, t = env.t;
    cache.dt = dt;
    // 发射
    env.emitters.forEach((e, i) => {
      if (!e.enabled || t < e.start - 1e-9 || t >= e.end || !(e.rate > 0)) return;
      if (st.acc[i] === undefined) st.acc[i] = 0;
      st.acc[i] += e.rate * dt;
      let guard = 0;
      while (st.acc[i] >= 1 && guard++ < 4000) { st.acc[i] -= 1; spawn(cache, st, env, prev, i, null); }
    });
    // 碰撞体的 BVH（拓扑不变则只更新包围盒）
    for (const c of env.colliders) {
      if (c.bvh && c.bvh.idx === c.mesh.idx && c.bvh.pos.length === c.mesh.pos.length) c.bvh.refit(c.mesh.pos);
      else c.bvh = new Mesh.BVH(c.mesh.pos, c.mesh.idx);
    }
    const g = env.gravity, w = env.wind, acc = [0, 0, 0], p0 = [0, 0, 0], p1 = [0, 0, 0], nrm = [0, 0, 0], sv = [0, 0, 0];
    const H = st.H;
    for (let k = 0; k < st.n;) {
      st.age[k] += dt;
      if (st.age[k] >= st.life[k]) { st.kill(k); continue; }
      const i3 = k * 3;
      let vx = st.v[i3], vy = st.v[i3 + 1], vz = st.v[i3 + 2];
      let px = st.p[i3], py = st.p[i3 + 1], pz = st.p[i3 + 2];
      const e = env.emitters[st.em[k]];
      acc[0] = g[0] + w[0]; acc[1] = g[1] + w[1]; acc[2] = g[2] + w[2];
      const pp = [px, py, pz];
      for (const a of env.attractors) {
        const dx = a.pos[0] - px, dy = a.pos[1] - py, dz = a.pos[2] - pz, d = Math.hypot(dx, dy, dz);
        if (d < a.radius && d > 1e-6) { const f = a.strength * U.smoothstep(a.radius, 0, d) / d; acc[0] += dx * f; acc[1] += dy * f; acc[2] += dz * f; }
      }
      for (const f of env.fields) F.accel(f, pp, acc, 12);
      vx += acc[0] * dt; vy += acc[1] * dt; vz += acc[2] * dt;
      const dr = Math.exp(-(e ? e.drag : 0) * dt);
      vx *= dr; vy *= dr; vz *= dr;
      p0[0] = px; p0[1] = py; p0[2] = pz;
      px += vx * dt; py += vy * dt; pz += vz * dt;
      p1[0] = px; p1[1] = py; p1[2] = pz;
      const rad = Math.max(0.5, st.size0[k] * 0.5);
      // 碰撞
      for (const c of env.colliders) {
        let hit = c.bvh.segment(p0, p1), hn = null, hq = null, contact = false;
        if (hit) {
          const pm = prev && prev.colliders.find((x) => x.mesh.idx === c.mesh.idx);
          const m = c.mesh, f = hit.tri, a = m.idx[f * 3] * 3, b = m.idx[f * 3 + 1] * 3, cc = m.idx[f * 3 + 2] * 3;
          if (pm) { sv[0] = (m.pos[a] - pm.mesh.pos[a] + m.pos[b] - pm.mesh.pos[b] + m.pos[cc] - pm.mesh.pos[cc]) / (3 * dt); sv[1] = (m.pos[a + 1] - pm.mesh.pos[a + 1] + m.pos[b + 1] - pm.mesh.pos[b + 1] + m.pos[cc + 1] - pm.mesh.pos[cc + 1]) / (3 * dt); sv[2] = (m.pos[a + 2] - pm.mesh.pos[a + 2] + m.pos[b + 2] - pm.mesh.pos[b + 2] + m.pos[cc + 2] - pm.mesh.pos[cc + 2]) / (3 * dt); }
          else { sv[0] = sv[1] = sv[2] = 0; }
          const vn = (vx - sv[0]) * hit.n[0] + (vy - sv[1]) * hit.n[1] + (vz - sv[2]) * hit.n[2];
          if (vn < 0) {
            hn = hit.n;
            hq = [p0[0] + (p1[0] - p0[0]) * hit.t, p0[1] + (p1[1] - p0[1]) * hit.t, p0[2] + (p1[2] - p0[2]) * hit.t];
          }
        } else {
          const cp = c.bvh.closest(p1, rad);
          if (cp) {
            const side = (p1[0] - cp.q[0]) * cp.n[0] + (p1[1] - cp.q[1]) * cp.n[1] + (p1[2] - cp.q[2]) * cp.n[2];
            if (side > 0 && cp.d < rad) { hn = cp.n; hq = cp.q; contact = true; sv[0] = sv[1] = sv[2] = 0; }
          }
        }
        if (!hn) continue;
        let rx = vx - sv[0], ry = vy - sv[1], rz = vz - sv[2];
        const vn = rx * hn[0] + ry * hn[1] + rz * hn[2];
        if (vn < 0) {
          const j = -(1 + (contact ? 0 : c.bounce)) * vn;
          rx += hn[0] * j; ry += hn[1] * j; rz += hn[2] * j;
          const tn = rx * hn[0] + ry * hn[1] + rz * hn[2];
          const tx = rx - hn[0] * tn, ty = ry - hn[1] * tn, tz = rz - hn[2] * tn, fr = 1 - c.friction;
          rx = rx - tx * (1 - fr); ry = ry - ty * (1 - fr); rz = rz - tz * (1 - fr);
          vx = rx + sv[0]; vy = ry + sv[1]; vz = rz + sv[2];
          // 碰撞事件：颜色 / 寿命变化 / 次级发射
          if (!contact) {
            st.hit[k] = Math.min(1, st.hit[k] + c.hitMix);
            if (c.hitLife > 0 && c.hitLife !== 1) st.life[k] = st.age[k] + (st.life[k] - st.age[k]) * c.hitLife;
            if (c.sec && c.sec.count > 0 && !(st.flags[k] & 2)) {
              nrm[0] = hn[0]; nrm[1] = hn[1]; nrm[2] = hn[2];
              const base = [vx, vy, vz];
              for (let s = 0; s < c.sec.count; s++) spawn(cache, st, env, prev, st.em[k], c.sec, [hq[0] + hn[0] * 2, hq[1] + hn[1] * 2, hq[2] + hn[2] * 2], nrm, base);
            }
            st.flags[k] |= 2;
          }
          p1[0] = hq[0] + hn[0] * (rad + 0.25); p1[1] = hq[1] + hn[1] * (rad + 0.25); p1[2] = hq[2] + hn[2] * (rad + 0.25);
        }
      }
      st.p[i3] = p1[0]; st.p[i3 + 1] = p1[1]; st.p[i3 + 2] = p1[2];
      st.v[i3] = vx; st.v[i3 + 1] = vy; st.v[i3 + 2] = vz;
      if (H && st.step % cache.stride === 0) {
        const h = st.hh[k], o = (k * H + h) * 3;
        st.hist[o] = p1[0]; st.hist[o + 1] = p1[1]; st.hist[o + 2] = p1[2];
        st.hh[k] = (h + 1) % H; if (st.hc[k] < H) st.hc[k]++;
      }
      k++;
    }
  }

  // ---------------- 取样（供渲染）：不推进模拟、不触发事件 ----------------
  S.sample = function (project, comp, layer, t) {
    const cache = S.getCache(project, comp, layer);
    const f = t * cache.rate, step = Math.floor(f + 1e-9), fr = U.clamp(f - step, 0, 1);
    const s0 = cache.stateAt(step), s1 = fr > 1e-4 ? cache.stateAt(step + 1) : s0;
    return { cache: cache, s0: s0, s1: s1, fr: fr };
  };

  // 生成渲染数据：实例 [x,y,z,size,r,g,b,a]；拖尾顶点 [x,y,z,r,g,b,a]
  S.buildRender = function (project, comp, layer, t, camEye) {
    const smp = S.sample(project, comp, layer, t);
    const ctx = E.context(project, comp.id, t), P = layer.particles;
    const s0 = smp.s0, s1 = smp.s1, fr = smp.fr, n = s0.n, H = s0.H;
    const inst = new Float32Array(n * 8);
    const ems = P.emitters.map((em) => ({
      sizeStart: E.val(ctx, layer, em.sizeStart), sizeEnd: E.val(ctx, layer, em.sizeEnd),
      c0: E.val(ctx, layer, em.colorStart), c1: E.val(ctx, layer, em.colorMid), c2: E.val(ctx, layer, em.colorEnd),
      o0: E.val(ctx, layer, em.opacityStart), o1: E.val(ctx, layer, em.opacityEnd),
    }));
    const hitCols = P.colliders.map((c) => E.val(ctx, layer, c.hitColor));
    const trail = P.trail && P.trail.enabled && H ? { len: E.val(ctx, layer, P.trail.length), width: E.val(ctx, layer, P.trail.width), color: E.val(ctx, layer, P.trail.color), fade: E.val(ctx, layer, P.trail.fade) } : null;
    let tv = null, tn = 0;
    if (trail) tv = new Float32Array(n * (H + 1) * 6 * 7);
    for (let k = 0; k < n; k++) {
      const i3 = k * 3, same = s1 !== s0 && s1.id[k] === s0.id[k];
      const x = s0.p[i3] + (same ? (s1.p[i3] - s0.p[i3]) * fr : 0), y = s0.p[i3 + 1] + (same ? (s1.p[i3 + 1] - s0.p[i3 + 1]) * fr : 0), z = s0.p[i3 + 2] + (same ? (s1.p[i3 + 2] - s0.p[i3 + 2]) * fr : 0);
      const age = s0.age[k] + (same ? (s1.age[k] - s0.age[k]) * fr : 0), u = U.clamp(age / s0.life[k], 0, 1);
      const e = ems[s0.em[k]] || ems[0], seed = s0.seed[k];
      const size = U.lerp(e.sizeStart, e.sizeEnd, u) * (0.75 + seed * 0.5);
      let r, g, b;
      if (u < 0.5) { const q = u * 2; r = U.lerp(e.c0[0], e.c1[0], q); g = U.lerp(e.c0[1], e.c1[1], q); b = U.lerp(e.c0[2], e.c1[2], q); }
      else { const q = (u - 0.5) * 2; r = U.lerp(e.c1[0], e.c2[0], q); g = U.lerp(e.c1[1], e.c2[1], q); b = U.lerp(e.c1[2], e.c2[2], q); }
      let a = U.lerp(e.o0, e.o1, u) * (e.c0[3] === undefined ? 1 : e.c0[3]);
      const hm = s0.hit[k];
      if (hm > 0 && hitCols.length) { const hc = hitCols[0]; r = U.lerp(r, hc[0], hm); g = U.lerp(g, hc[1], hm); b = U.lerp(b, hc[2], hm); }
      if (s0.flags[k] & 1) a *= 0.85;
      const o = k * 8;
      inst[o] = x; inst[o + 1] = y; inst[o + 2] = z; inst[o + 3] = size; inst[o + 4] = r; inst[o + 5] = g; inst[o + 6] = b; inst[o + 7] = a;
      if (trail) {
        const cnt = s0.hc[k], head = s0.hh[k], pts = [];
        for (let j = 0; j < cnt; j++) { const h = (head - cnt + j + H * 2) % H, q = (k * H + h) * 3; pts.push(s0.hist[q], s0.hist[q + 1], s0.hist[q + 2]); }
        pts.push(x, y, z);
        const m = pts.length / 3;
        if (m >= 2) {
          const tr = trail.color, pw = Math.max(0.2, trail.fade);
          let pax = 0, pay = 0, paz = 0, pbx = 0, pby = 0, pbz = 0, pal = 0;
          for (let j = 0; j < m; j++) {
            const qx = pts[j * 3], qy = pts[j * 3 + 1], qz = pts[j * 3 + 2];
            const j0 = Math.max(0, j - 1), j1 = Math.min(m - 1, j + 1);
            const tx = pts[j1 * 3] - pts[j0 * 3], ty = pts[j1 * 3 + 1] - pts[j0 * 3 + 1], tz = pts[j1 * 3 + 2] - pts[j0 * 3 + 2];
            const ex = qx - camEye[0], ey = qy - camEye[1], ez = qz - camEye[2];
            let sx = ty * ez - tz * ey, sy = tz * ex - tx * ez, sz = tx * ey - ty * ex;
            const sl = Math.hypot(sx, sy, sz) || 1; sx /= sl; sy /= sl; sz /= sl;
            const f = j / (m - 1), w = Math.max(0.4, size * trail.width * (0.2 + 0.8 * f)) * 0.5;
            const al = a * (tr[3] === undefined ? 1 : tr[3]) * Math.pow(f, pw * 2);
            const ax = qx + sx * w, ay = qy + sy * w, az = qz + sz * w, bx = qx - sx * w, by = qy - sy * w, bz = qz - sz * w;
            if (j > 0) {
              let o2 = tn * 7;
              tv[o2] = pax; tv[o2 + 1] = pay; tv[o2 + 2] = paz; tv[o2 + 3] = tr[0]; tv[o2 + 4] = tr[1]; tv[o2 + 5] = tr[2]; tv[o2 + 6] = pal; o2 += 7;
              tv[o2] = pbx; tv[o2 + 1] = pby; tv[o2 + 2] = pbz; tv[o2 + 3] = tr[0]; tv[o2 + 4] = tr[1]; tv[o2 + 5] = tr[2]; tv[o2 + 6] = pal; o2 += 7;
              tv[o2] = ax; tv[o2 + 1] = ay; tv[o2 + 2] = az; tv[o2 + 3] = tr[0]; tv[o2 + 4] = tr[1]; tv[o2 + 5] = tr[2]; tv[o2 + 6] = al; o2 += 7;
              tv[o2] = pbx; tv[o2 + 1] = pby; tv[o2 + 2] = pbz; tv[o2 + 3] = tr[0]; tv[o2 + 4] = tr[1]; tv[o2 + 5] = tr[2]; tv[o2 + 6] = pal; o2 += 7;
              tv[o2] = bx; tv[o2 + 1] = by; tv[o2 + 2] = bz; tv[o2 + 3] = tr[0]; tv[o2 + 4] = tr[1]; tv[o2 + 5] = tr[2]; tv[o2 + 6] = al; o2 += 7;
              tv[o2] = ax; tv[o2 + 1] = ay; tv[o2 + 2] = az; tv[o2 + 3] = tr[0]; tv[o2 + 4] = tr[1]; tv[o2 + 5] = tr[2]; tv[o2 + 6] = al;
              tn += 6;
            }
            pax = ax; pay = ay; paz = az; pbx = bx; pby = by; pbz = bz; pal = al;
          }
        }
      }
    }
    return { count: n, inst: inst, trailVerts: tv, trailCount: tn, cache: smp.cache };
  };
  S.stats = function (project, comp, layer, t) { const s = S.sample(project, comp, layer, t); return { alive: s.s0.n, step: s.s0.step, snapshots: s.cache.snaps.size }; };
})();
