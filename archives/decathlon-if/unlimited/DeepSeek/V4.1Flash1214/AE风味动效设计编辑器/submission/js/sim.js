// 确定性粒子模拟：多发射器、空间场力、地面/变形网格碰撞、二次发射、轨迹缓存
import {
  createEvalContext, worldMatrix3D, findLayer, evaluateProp,
} from './anim.js';
import { evaluateNode, evaluateAllFields } from './nodes.js';
import { evalFieldDisplacement, sampleTriangleSurface, sampleLoopsLength } from './geometry.js';
import {
  m4, mulberry32, hexToRgb, clamp, lerp, smoothstep, v3,
} from './math.js';

const Q_RATE = 30; // 几何取样量化到 30Hz
const RADIUS = 0.022;

function quantTime(t, rate = Q_RATE) { return Math.round(t * rate) / rate; }

export function simSignature(comp, layer) {
  const P = layer.particles;
  const srcIds = new Set();
  for (const e of P.emitters || []) if (e.sourceLayerId) srcIds.add(e.sourceLayerId);
  if (P.collision?.sourceLayerId) srcIds.add(P.collision.sourceLayerId);
  if (P.collision?.floorLayerId) srcIds.add(P.collision.floorLayerId);
  const sourceLayers = [...srcIds].map((id) => {
    const L = findLayer(comp, id);
    if (!L) return { id, missing: true };
    return {
      id: L.id, name: L.name, type: L.type, transform: L.transform, pins: L.pins || [], shape: L.shape || null,
      text: L.text?.content, nodeId: L.nodeId, inPoint: L.inPoint, outPoint: L.outPoint,
    };
  });
  const textContents = (comp.layers || []).filter((l) => l.type === 'text').map((l) => [l.id, l.text?.content, l.text?.size, l.text?.tracking, l.inPoint, l.outPoint]);
  return JSON.stringify([P, comp.fields || [], comp.nodes || {}, sourceLayers, textContents, layer.inPoint, layer.outPoint, comp.duration]);
}

function transformWorldMesh(mesh, M) {
  const pos = new Float32Array(mesh.positions.length), nor = new Float32Array(mesh.normals.length);
  const NM = m4.normalMat3(M);
  for (let i = 0; i < pos.length; i += 3) {
    const p = m4.transformPoint(M, [mesh.positions[i], mesh.positions[i + 1], mesh.positions[i + 2]]);
    pos[i] = p[0]; pos[i + 1] = p[1]; pos[i + 2] = p[2];
    const x = mesh.normals[i], y = mesh.normals[i + 1], z = mesh.normals[i + 2];
    let nx = NM[0] * x + NM[3] * y + NM[6] * z;
    let ny = NM[1] * x + NM[4] * y + NM[7] * z;
    let nz = NM[2] * x + NM[5] * y + NM[8] * z;
    const l = Math.hypot(nx, ny, nz) || 1;
    nor[i] = nx / l; nor[i + 1] = ny / l; nor[i + 2] = nz / l;
  }
  return { positions: pos, normals: nor, vertexCount: mesh.vertexCount || pos.length / 3 };
}

function boundsOfPositions(pos) {
  let min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      if (pos[i + k] < min[k]) min[k] = pos[i + k];
      if (pos[i + k] > max[k]) max[k] = pos[i + k];
    }
  }
  return { min, max };
}

function buildWorldSource(comp, nodeId, sourceLayerId, t, sourceCache, opts = {}) {
  const rate = opts.rate || 24;
  const tq = quantTime(t, rate);
  const key = `${nodeId}|${sourceLayerId || ''}|${rate}|${opts.fast ? 'f' : 'n'}|${tq}`;
  if (sourceCache.has(key)) return sourceCache.get(key);
  let out = null;
  if (nodeId) {
    const ctx = createEvalContext(comp, tq);
    if (opts.fast) ctx.fastDeform = true;
    const res = evaluateNode(comp, nodeId, null, ctx, tq);
    const layer = sourceLayerId ? findLayer(comp, sourceLayerId) : null;
    const M = layer ? worldMatrix3D(layer, tq, ctx) : m4.identity();
    if (res) {
      if (res.kind === 'mesh') {
        const world = transformWorldMesh(res.mesh, M);
        out = { kind: 'mesh', ...world, bounds: boundsOfPositions(world.positions), matrix: M, sourceLayer: layer };
      } else if (res.kind === 'points') {
        const points = res.points.map((pt) => {
          const p = m4.transformPoint(M, pt.p);
          const n = m4.transformDir(M, pt.n || [0, 0, 1]);
          const nl = Math.hypot(n[0], n[1], n[2]) || 1;
          return { p, n: [n[0] / nl, n[1] / nl, n[2] / nl] };
        });
        out = { kind: 'points', points, matrix: M, sourceLayer: layer };
      } else if (res.kind === 'loops') {
        out = { kind: 'loops', loops: res.loops, matrix: M, sourceLayer: layer };
      }
    }
  }
  sourceCache.set(key, out);
  return out;
}

function sampleSourceWorld(src, count, rng, anchorLocal, nearRadius) {
  if (!src) return [];
  const M = src.matrix;
  if (src.kind === 'mesh') {
    let nearWorld = null;
    if (anchorLocal && nearRadius > 0) {
      const p = m4.transformPoint(M, anchorLocal);
      nearWorld = [p[0], p[1], p[2]];
    }
    let pts = sampleTriangleSurface(src, count, rng, nearWorld, nearRadius || 0);
    if (!pts.length) pts = sampleTriangleSurface(src, count, rng, null, 0);
    return pts;
  }
  if (src.kind === 'points') {
    const list = src.points;
    if (!list.length) return [];
    const anchorWorld = anchorLocal ? m4.transformPoint(M, anchorLocal) : null;
    let cand = list;
    if (anchorWorld && nearRadius > 0) {
      const f = list.filter((pt) => Math.hypot(pt.p[0] - anchorWorld[0], pt.p[1] - anchorWorld[1], pt.p[2] - anchorWorld[2]) <= nearRadius);
      if (f.length) cand = f;
    }
    const out = [];
    for (let i = 0; i < count; i++) {
      const pt = cand[Math.floor(rng() * cand.length) % cand.length];
      out.push({ p: pt.p.slice(), n: pt.n.slice() });
    }
    return out;
  }
  if (src.kind === 'loops') {
    const pts2 = sampleLoopsLength(src.loops, count, rng);
    return pts2.map((s) => {
      const p = m4.transformPoint(M, [s.p[0], s.p[1], 0]);
      const n2 = m4.transformDir(M, [0, 0, 1]);
      const nl = Math.hypot(n2[0], n2[1], n2[2]) || 1;
      return { p: [p[0], p[1], p[2]], n: [n2[0] / nl, n2[1] / nl, n2[2] / nl] };
    });
  }
  return [];
}

// ---------- collision helpers ----------
function closestPointOnTriangle(p, a, b, c) {
  const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const ap = [p[0] - a[0], p[1] - a[1], p[2] - a[2]];
  const dot = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  const d1 = dot(ab, ap), d2 = dot(ac, ap);
  if (d1 <= 0 && d2 <= 0) return a;
  const bp = [p[0] - b[0], p[1] - b[1], p[2] - b[2]];
  const d3 = dot(ab, bp), d4 = dot(ac, bp);
  if (d3 >= 0 && d4 <= d3) return b;
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) {
    const v = d1 / (d1 - d3);
    return [a[0] + ab[0] * v, a[1] + ab[1] * v, a[2] + ab[2] * v];
  }
  const cp = [p[0] - c[0], p[1] - c[1], p[2] - c[2]];
  const d5 = dot(ab, cp), d6 = dot(ac, cp);
  if (d6 >= 0 && d5 <= d6) return c;
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) {
    const w = d2 / (d2 - d6);
    return [a[0] + ac[0] * w, a[1] + ac[1] * w, a[2] + ac[2] * w];
  }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && (d4 - d3) >= 0 && (d5 - d6) >= 0) {
    const w = (d4 - d3) / ((d4 - d3) + (d5 - d6));
    return [b[0] + (c[0] - b[0]) * w, b[1] + (c[1] - b[1]) * w, b[2] + (c[2] - b[2]) * w];
  }
  const denom = 1 / (va + vb + vc);
  const v = vb * denom, w = vc * denom;
  return [a[0] + ab[0] * v + ac[0] * w, a[1] + ab[1] * v + ac[1] * w, a[2] + ab[2] * v + ac[2] * w];
}

function buildCollider(src) {
  const pos = src.positions;
  const triCount = Math.floor(pos.length / 9);
  const tris = [];
  for (let t = 0; t < triCount; t++) {
    const i = t * 9;
    const a = [pos[i], pos[i + 1], pos[i + 2]], b = [pos[i + 3], pos[i + 4], pos[i + 5]], c = [pos[i + 6], pos[i + 7], pos[i + 8]];
    const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const nl = Math.hypot(n[0], n[1], n[2]) || 1;
    n[0] /= nl; n[1] /= nl; n[2] /= nl;
    if (nl < 1e-9) continue;
    tris.push({ a, b, c, n });
  }
  const grid = new Map();
  const cell = 0.42;
  for (let ti = 0; ti < tris.length; ti++) {
    const tr = tris[ti];
    let min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (const p of [tr.a, tr.b, tr.c]) for (let k = 0; k < 3; k++) { if (p[k] < min[k]) min[k] = p[k]; if (p[k] > max[k]) max[k] = p[k]; }
    const x0 = Math.floor(min[0] / cell), x1 = Math.floor(max[0] / cell);
    const y0 = Math.floor(min[1] / cell), y1 = Math.floor(max[1] / cell);
    const z0 = Math.floor(min[2] / cell), z1 = Math.floor(max[2] / cell);
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) {
      const k = `${x},${y},${z}`;
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k).push(ti);
    }
  }
  return { tris, grid, cell, bounds: src.bounds };
}

function colliderQuery(collider, p, maxDist) {
  if (!collider || !collider.bounds) return null;
  const b = collider.bounds;
  if (p[0] < b.min[0] - maxDist || p[0] > b.max[0] + maxDist || p[1] < b.min[1] - maxDist || p[1] > b.max[1] + maxDist || p[2] < b.min[2] - maxDist || p[2] > b.max[2] + maxDist) return null;
  const cell = collider.cell;
  const cx = Math.floor(p[0] / cell), cy = Math.floor(p[1] / cell), cz = Math.floor(p[2] / cell);
  const seen = new Set();
  let best = null, bestD2 = maxDist * maxDist;
  for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
    const arr = collider.grid.get(`${cx + dx},${cy + dy},${cz + dz}`);
    if (!arr) continue;
    for (const ti of arr) {
      if (seen.has(ti)) continue;
      seen.add(ti);
      const tr = collider.tris[ti];
      const cp = closestPointOnTriangle(p, tr.a, tr.b, tr.c);
      const ddx = p[0] - cp[0], ddy = p[1] - cp[1], ddz = p[2] - cp[2];
      const d2 = ddx * ddx + ddy * ddy + ddz * ddz;
      if (d2 < bestD2) {
        bestD2 = d2;
        let n = tr.n;
        if (ddx * n[0] + ddy * n[1] + ddz * n[2] < 0) n = [-n[0], -n[1], -n[2]];
        best = { point: cp, normal: n, dist: Math.sqrt(d2) };
      }
    }
  }
  return best;
}

// ---------- build simulation ----------
export function buildSimulation(comp, layer) {
  const P = layer.particles;
  const dt = P.simDt || 1 / 90;
  const duration = comp.duration;
  const totalSteps = Math.ceil(duration / dt) + 1;
  const rng = mulberry32(P.seed || 1);
  const maxParticles = P.maxParticles || 4000;
  const particles = [];
  const sourceCache = new Map();
  const colliderCache = new Map();
  const stats = {
    emitted: 0, secondary: 0, floorHits: 0, meshHits: 0, activePeak: 0,
    emitters: [], steps: totalSteps, dt,
  };
  let secondaryCap = 520;

  const colorCache = new Map();
  const rgb = (hex) => {
    if (colorCache.has(hex)) return colorCache.get(hex);
    const c = hexToRgb(hex);
    colorCache.set(hex, c);
    return c;
  };
  const emitterCfgs = (P.emitters || []).map((e, idx) => ({
    index: idx, name: e.name || `发射器 ${idx + 1}`,
    sizeStart: e.sizeStart ?? 0.05, sizeMid: e.sizeMid ?? (e.sizeStart ?? 0.05), sizeEnd: e.sizeEnd ?? 0.01,
    colors: [rgb(e.colorStart || '#fff0b0'), rgb(e.colorMid || '#ff8a2a'), rgb(e.colorEnd || '#a32108')],
    opacityEnd: e.opacityEnd ?? 0,
    gravityScale: e.gravityScale ?? 1, dragScale: e.dragScale ?? 1,
    collisions: e.collisions !== false, trail: e.trail !== false,
    trailLen: P.trail?.enabled === false ? 0 : (P.trail?.length ?? 0.3),
  }));
  const secondaryCfg = {
    index: -1, name: '二次火星', sizeStart: 0.034, sizeMid: 0.028, sizeEnd: 0.004,
    colors: [rgb('#ffc46e'), rgb('#ff6b26'), rgb('#8e240a')], opacityEnd: 0,
    gravityScale: 0.8, dragScale: 1.15, collisions: false, trail: true, trailLen: P.trail?.length ?? 0.3,
  };
  for (const e of P.emitters || []) stats.emitters.push({ name: e.name, count: 0 });

  const emState = (P.emitters || []).map((e) => ({
    e, acc: 0,
    events: (e.events || []).map((ev) => ({ t: ev.t, count: Math.max(0, Math.round(ev.count || 0)), fired: false })),
  }));

  function randomDirection(base, spread) {
    // random vector in sphere blended with base
    const u = rng() * 2 - 1, a = rng() * Math.PI * 2;
    const s = Math.sqrt(Math.max(0, 1 - u * u));
    const rx = s * Math.cos(a), ry = u, rz = s * Math.sin(a);
    const b = base || [0, 1, 0];
    let x = b[0] + rx * spread, y = b[1] + ry * spread, z = b[2] + rz * spread;
    const l = Math.hypot(x, y, z) || 1;
    return [x / l, y / l, z / l];
  }
  function makeParticle(em, cfg, birth, pos, vel, life) {
    return {
      birth, life, deathTime: birth + life, p: pos.slice(), v: vel.slice(), hist: [pos.slice()],
      cfg, hits: 0, lastHit: -10, secondary: cfg.index === -1, dead: false, emitterIndex: em ? em.index : -1,
      emitterName: em ? em.name : '二次火星',
    };
  }
  function emitFrom(em, count, time, ctx, queue) {
    if (!count) return 0;
    let src = null;
    if (em.sourceNodeId) src = buildWorldSource(comp, em.sourceNodeId, em.sourceLayerId, time, sourceCache, { rate: 24, fast: false });
    const anchor = em.anchorPoint || [0, 0, 0];
    let samples = [];
    if (src) samples = sampleSourceWorld(src, count, rng, anchor, em.nearRadius || 0);
    const anchorWorld = src ? (() => { const p = m4.transformPoint(src.matrix, anchor); return [p[0], p[1], p[2]]; })() : anchor;
    if (!samples.length) {
      for (let i = 0; i < count; i++) {
        const dir = randomDirection([0, 1, 0], 0.6);
        samples.push({ p: [anchorWorld[0] + dir[0] * 0.06, anchorWorld[1] + dir[1] * 0.06, anchorWorld[2] + dir[2] * 0.06], n: dir });
      }
    }
    let made = 0;
    for (let i = 0; i < count; i++) {
      if (particles.length + queue.length >= maxParticles) break;
      const sm = samples[i % samples.length];
      const normal = sm.n || [0, 1, 0];
      const dirBase = em.kind === 'continuous'
        ? [normal[0] * 0.65 + (em.direction?.[0] ?? 0) * 0.5 + 0.05, normal[1] * 0.65 + (em.direction?.[1] ?? 1) * 0.55, normal[2] * 0.65 + (em.direction?.[2] ?? 0) * 0.5]
        : [(em.direction?.[0] ?? 0.4) + normal[0] * 0.55, (em.direction?.[1] ?? 0.8) + normal[1] * 0.55, (em.direction?.[2] ?? 0.4) + normal[2] * 0.55];
      const dir = randomDirection(dirBase, em.spread ?? 0.8);
      const sp = lerp(em.speed?.[0] ?? 1, em.speed?.[1] ?? 3, Math.pow(rng(), 0.8));
      const life = lerp(em.life?.[0] ?? 0.6, em.life?.[1] ?? 1.4, rng());
      const jitter = 0.008;
      const pos = [sm.p[0] + normal[0] * jitter + (rng() - 0.5) * 0.02, sm.p[1] + normal[1] * jitter + (rng() - 0.5) * 0.02, sm.p[2] + normal[2] * jitter + (rng() - 0.5) * 0.02];
      const part = makeParticle(em, emitterCfgs[em.origIndex ?? 0], time, pos, [dir[0] * sp, dir[1] * sp, dir[2] * sp], life);
      queue.push(part);
      made++;
    }
    if (made && em.origIndex !== undefined) stats.emitters[em.origIndex].count += made;
    stats.emitted += made;
    return made;
  }
  function emitSecondary(point, normal, parent, time, nextQueue) {
    if (secondaryCap <= 0) return;
    const C = P.collision;
    const n = Math.max(0, Math.round(C.secondaryCount ?? 2));
    for (let k = 0; k < n; k++) {
      if (particles.length + nextQueue.length >= maxParticles || secondaryCap <= 0) break;
      const dir = randomDirection([normal[0] * 0.8 + (parent.v[0] / 12), normal[1] * 0.8 + 0.25, normal[2] * 0.8], 0.85);
      const sp = (C.secondarySpeed ?? 0.9) * (0.5 + rng());
      const life = (C.secondaryLife ?? 0.32) * (0.7 + rng() * 0.7);
      const pos = [point[0] + normal[0] * 0.012, point[1] + normal[1] * 0.012, point[2] + normal[2] * 0.012];
      const part = makeParticle(null, secondaryCfg, time, pos, [dir[0] * sp, dir[1] * sp, dir[2] * sp], life);
      part.secondary = true;
      nextQueue.push(part);
      secondaryCap--;
      stats.secondary++;
    }
  }

  function handleHit(p, n, point, time, restitution, friction, nextQueue, isMesh, surfVel = null) {
    const sv = surfVel || [0, 0, 0];
    if (time - (p.lastHit ?? -10) < 0.05) {
      // 冷却期内只做物理反弹，不重复触发事件
      const v0 = p.v;
      const vn0 = (v0[0] - sv[0]) * n[0] + (v0[1] - sv[1]) * n[1] + (v0[2] - sv[2]) * n[2];
      if (vn0 < 0) {
        const k = (1 + restitution) * vn0;
        v0[0] -= k * n[0]; v0[1] -= k * n[1]; v0[2] -= k * n[2];
      }
      return;
    }
    p.lastHit = time;
    const v = p.v;
    const rel = [v[0] - sv[0], v[1] - sv[1], v[2] - sv[2]];
    const vn = rel[0] * n[0] + rel[1] * n[1] + rel[2] * n[2];
    if (vn < 0) {
      const k = (1 + restitution) * vn;
      rel[0] -= k * n[0]; rel[1] -= k * n[1]; rel[2] -= k * n[2];
      // tangential friction
      const after = rel[0] * n[0] + rel[1] * n[1] + rel[2] * n[2];
      const tx = rel[0] - after * n[0], ty = rel[1] - after * n[1], tz = rel[2] - after * n[2];
      rel[0] = after * n[0] + tx * friction; rel[1] = after * n[1] + ty * friction; rel[2] = after * n[2] + tz * friction;
      if (Math.abs(rel[1]) < 0.06 && n[1] > 0.5) rel[1] = 0;
      v[0] = rel[0] + sv[0]; v[1] = rel[1] + sv[1]; v[2] = rel[2] + sv[2];
    }
    p.hits++;
    // 碰撞触发寿命缩短与颜色冷却
    const ageNow = Math.max(0, time - p.birth);
    p.life = Math.min(p.life, ageNow + Math.max(0.1, p.life * 0.42));
    p.deathTime = p.birth + p.life;
    p.cooled = Math.min(1, (p.cooled || 0) + 0.45);
    if (isMesh) stats.meshHits++; else stats.floorHits++;
    if (P.collision?.secondary && !p.secondary && p.hits === 1 && rng() < (P.collision.secondaryChance ?? 0.62)) {
      emitSecondary(point, n, p, time, nextQueue);
    }
  }

  const floorCache = new Map();
  function floorInfoAt(time) {
    const coll = P.collision || {};
    if (!coll.floorLayerId) return null;
    const q = quantTime(time, 12);
    if (floorCache.has(q)) return floorCache.get(q);
    let out = null;
    const layer = findLayer(comp, coll.floorLayerId);
    if (layer && layer.nodeId) {
      const buildAt = (tt) => {
        const src = buildWorldSource(comp, layer.nodeId, layer.id, tt, sourceCache, { rate: 12, fast: true });
        if (!src || src.kind !== 'mesh' || !src.positions.length) return null;
        let sx = 0, sy = 0, sz = 0;
        const cnt = src.positions.length / 3;
        for (let i = 0; i < src.positions.length; i += 3) { sx += src.positions[i]; sy += src.positions[i + 1]; sz += src.positions[i + 2]; }
        const point = [sx / cnt, sy / cnt, sz / cnt];
        const nv = m4.transformDir(src.matrix || m4.identity(), [0, 1, 0]);
        const nl = Math.hypot(nv[0], nv[1], nv[2]) || 1;
        return { point, normal: [nv[0] / nl, nv[1] / nl, nv[2] / nl] };
      };
      const cur = buildAt(q);
      if (cur) {
        const pq = quantTime(q - 1 / 12 - 1e-5, 12);
        const prev = buildAt(pq);
        const dtq = Math.max(1 / 120, q - pq);
        const vel = prev ? [(cur.point[0] - prev.point[0]) / dtq, (cur.point[1] - prev.point[1]) / dtq, (cur.point[2] - prev.point[2]) / dtq] : [0, 0, 0];
        out = { ...cur, vel };
      }
    }
    floorCache.set(q, out);
    return out;
  }

  for (let step = 0; step <= totalSteps; step++) {
    const time = step * dt;
    const ctxStep = createEvalContext(comp, time);
    const fieldVals = evaluateAllFields(comp, time, ctxStep);
    const bornNow = [];
    // emission
    for (let ei = 0; ei < emState.length; ei++) {
      const st = emState[ei];
      const e = st.e;
      if (e.kind === 'continuous') {
        if (time >= (e.start ?? 0) && time <= (e.end ?? duration)) {
          st.acc += (e.rate ?? 0) * dt;
          let count = 0;
          while (st.acc >= 1 && count < 8) { st.acc -= 1; count++; }
          if (count > 0) {
            emitFrom({ ...e, kind: 'continuous', origIndex: ei }, count, time, ctxStep, bornNow);
          }
        }
      } else {
        for (const ev of st.events) {
          if (!ev.fired && time >= ev.t - 1e-9) {
            ev.fired = true;
            emitFrom({ ...e, kind: 'events', origIndex: ei }, ev.count, time, ctxStep, bornNow);
          }
        }
      }
    }
    for (const p of bornNow) particles.push(p);

    // collision mesh availability check
    const coll = P.collision || {};
    let collider = null;
    if (coll.enabled && coll.meshCollision && coll.meshNodeId) {
      let need = false;
      for (const p of particles) {
        if (p.dead || !p.cfg.collisions) continue;
        if (time - p.birth < 0.055) continue;
        if (Math.abs(p.p[0]) < 3.2 && p.p[1] > -1.7 && p.p[1] < 2.9 && Math.abs(p.p[2]) < 2.6) { need = true; break; }
      }
      if (need) {
        const tq = quantTime(time, 12);
        if (colliderCache.has(tq)) collider = colliderCache.get(tq);
        else {
          const src = buildWorldSource(comp, coll.meshNodeId, coll.sourceLayerId, tq, sourceCache, { rate: 12, fast: true });
          collider = src && src.kind === 'mesh' ? buildCollider(src) : null;
          colliderCache.set(tq, collider);
        }
      }
    }

    const nextQueue = [];
    const floorY = coll.floorY ?? -1.8;
    const meshThresh = coll.meshThreshold ?? 0.045;
    const floorInfo = (coll.enabled !== false && coll.floorLayerId) ? floorInfoAt(time) : null;
    let prevColliderTried = false, prevCollider = null;
    const prevTq = quantTime(time - 1 / 12 - 1e-5, 12);
    const getPrevCollider = () => {
      if (!prevColliderTried) {
        prevColliderTried = true;
        if (colliderCache.has(prevTq)) prevCollider = colliderCache.get(prevTq);
        else if (coll.meshCollision && coll.meshNodeId) {
          const pv = buildWorldSource(comp, coll.meshNodeId, coll.sourceLayerId, prevTq, sourceCache, { rate: 12, fast: true });
          prevCollider = pv && pv.kind === 'mesh' ? buildCollider(pv) : null;
          colliderCache.set(prevTq, prevCollider);
        }
      }
      return prevCollider;
    };
    const activeNow = [];
    for (const p of particles) {
      if (p.dead) continue;
      if (p.birth > time + 1e-9) continue;
      if (time >= p.deathTime - 1e-9 && p.birth < time - 1e-9) { p.dead = true; continue; }
      const age = Math.max(0, time - p.birth);
      const cfg = p.cfg;
      // forces
      const g = P.forces?.gravity || [0, -4, 0];
      const dirF = P.forces?.directional || [0, 0, 0];
      let ax = g[0] * cfg.gravityScale + dirF[0];
      let ay = g[1] * cfg.gravityScale + dirF[1];
      let az = g[2] * cfg.gravityScale + dirF[2];
      for (const fv of fieldVals) {
        const d = evalFieldDisplacement(fv.field, fv.vals, p.p, time);
        ax += d[0] * 7.0; ay += d[1] * 7.0; az += d[2] * 7.0;
      }
      for (const at of (P.forces?.attractors || [])) {
        const ddx = at.position[0] - p.p[0], ddy = at.position[1] - p.p[1], ddz = at.position[2] - p.p[2];
        const d = Math.hypot(ddx, ddy, ddz);
        if (d > 1e-4 && d < (at.radius || 4)) {
          const f = (at.strength || 1) * Math.pow(1 - d / (at.radius || 4), 1.5);
          ax += (ddx / d) * f; ay += (ddy / d) * f; az += (ddz / d) * f;
        }
      }
      p.v[0] += ax * dt; p.v[1] += ay * dt; p.v[2] += az * dt;
      const drag = Math.exp(-(P.forces?.drag ?? 0.4) * cfg.dragScale * dt);
      p.v[0] *= drag; p.v[1] *= drag; p.v[2] *= drag;
      p.p[0] += p.v[0] * dt; p.p[1] += p.v[1] * dt; p.p[2] += p.v[2] * dt;

      const newTime = time + dt;
      // floor collision
      if (cfg.collisions && coll.enabled !== false) {
        if (floorInfo) {
          const fn = floorInfo.normal, fp = floorInfo.point;
          const d = (p.p[0] - fp[0]) * fn[0] + (p.p[1] - fp[1]) * fn[1] + (p.p[2] - fp[2]) * fn[2];
          if (d < RADIUS) {
            const push = RADIUS - d;
            p.p[0] += fn[0] * push; p.p[1] += fn[1] * push; p.p[2] += fn[2] * push;
            const point = [p.p[0] - fn[0] * RADIUS, p.p[1] - fn[1] * RADIUS, p.p[2] - fn[2] * RADIUS];
            handleHit(p, fn, point, newTime, coll.restitution ?? 0.45, coll.friction ?? 0.65, nextQueue, false, floorInfo.vel);
          }
        } else if (p.p[1] < floorY + RADIUS) {
          const point = [p.p[0], floorY, p.p[2]];
          p.p[1] = floorY + RADIUS;
          handleHit(p, [0, 1, 0], point, newTime, coll.restitution ?? 0.45, coll.friction ?? 0.65, nextQueue, false, [0, 0, 0]);
        }
        // mesh collision (only after leaving surface)
        if (collider && newTime - p.birth > 0.055) {
          const hit = colliderQuery(collider, p.p, RADIUS + meshThresh + 0.035);
          if (hit && hit.dist < RADIUS + meshThresh) {
            let surfVel = [0, 0, 0];
            const pc = getPrevCollider();
            if (pc) {
              const ph = colliderQuery(pc, hit.point, 0.45);
              if (ph && ph.dist < 0.3) {
                surfVel = [(hit.point[0] - ph.point[0]) * 12, (hit.point[1] - ph.point[1]) * 12, (hit.point[2] - ph.point[2]) * 12];
              }
            }
            // only collide when approaching the surface
            const vn = (p.v[0] - surfVel[0]) * hit.normal[0] + (p.v[1] - surfVel[1]) * hit.normal[1] + (p.v[2] - surfVel[2]) * hit.normal[2];
            if (vn < 0.08) {
              p.p[0] = hit.point[0] + hit.normal[0] * Math.max(RADIUS, hit.dist);
              p.p[1] = hit.point[1] + hit.normal[1] * Math.max(RADIUS, hit.dist);
              p.p[2] = hit.point[2] + hit.normal[2] * Math.max(RADIUS, hit.dist);
              handleHit(p, hit.normal, hit.point, newTime, (coll.restitution ?? 0.45) * 0.82, (coll.friction ?? 0.65) * 0.86, nextQueue, true, surfVel);
            }
          }
        }
      }
      p.hist.push([p.p[0], p.p[1], p.p[2]]);
      if (newTime - p.birth >= p.life - 1e-9) {
        p.dead = true;
        p.deathTime = p.birth + p.life;
      }
      activeNow.push(p);
    }
    for (const p of nextQueue) particles.push(p);
    if (activeNow.length > stats.activePeak) stats.activePeak = activeNow.length;
    if (time > duration) break;
  }

  // remove particles with empty history or never alive
  const aliveParticles = particles.filter((p) => p.hist && p.hist.length > 0);
  return {
    layerId: layer.id, compId: comp.id, dt, duration, particles: aliveParticles, stats,
    trail: { ...(P.trail || {}) }, collision: { ...(P.collision || {}) },
    maxParticles,
  };
}

// ---------- sampling ----------
function sampleCfgColor(cfg, u, cool) {
  const cols = cfg.colors;
  let c;
  if (u < 0.35) {
    const f = u / 0.35;
    c = [lerp(cols[0][0], cols[1][0], f), lerp(cols[0][1], cols[1][1], f), lerp(cols[0][2], cols[1][2], f)];
  } else {
    const f = clamp((u - 0.35) / 0.65, 0, 1);
    c = [lerp(cols[1][0], cols[2][0], f), lerp(cols[1][1], cols[2][1], f), lerp(cols[1][2], cols[2][2], f)];
  }
  if (cool > 0) {
    // 冷却偏移：向暗橙红偏移
    c = [lerp(c[0], 0.72, cool * 0.5), lerp(c[1], 0.22, cool * 0.55), lerp(c[2], 0.04, cool * 0.55)];
  }
  return c;
}

export function sampleSimulation(sim, t) {
  if (!sim) return { particles: [], trail: sim?.trail || {} };
  const dt = sim.dt;
  const out = [];
  const trailEnabled = sim.trail?.enabled !== false;
  const trailLen = Math.max(0.02, sim.trail?.length ?? 0.3);
  const maxTrailPts = 34;
  for (const p of sim.particles) {
    if (t < p.birth - 1e-6) continue;
    if (t > p.deathTime + 1e-6) continue;
    const rt = clamp(t - p.birth, 0, Math.max(0, p.life));
    const fi = rt / dt;
    let i0 = Math.floor(fi);
    if (i0 >= p.hist.length) i0 = p.hist.length - 1;
    let i1 = Math.min(p.hist.length - 1, i0 + 1);
    const f = i0 === i1 ? 0 : clamp(fi - i0, 0, 1);
    const a = p.hist[i0], b = p.hist[i1];
    const pos = [lerp(a[0], b[0], f), lerp(a[1], b[1], f), lerp(a[2], b[2], f)];
    const v = p.v;
    const u = clamp(rt / p.life, 0, 1);
    const cfg = p.cfg;
    let size;
    if (u < 0.35) size = lerp(cfg.sizeStart, cfg.sizeMid, u / 0.35);
    else size = lerp(cfg.sizeMid, cfg.sizeEnd, clamp((u - 0.35) / 0.65, 0, 1));
    const color = sampleCfgColor(cfg, u, p.cooled || 0);
    let alpha = smoothstep(0, 0.045, rt) * (1 - smoothstep(0.55, 1, u) * (1 - (cfg.opacityEnd ?? 0)));
    if (t > p.deathTime - 1e-6) alpha *= 0.0;
    let trail = null;
    if (trailEnabled && cfg.trail && p.hist.length > 1) {
      const backSteps = Math.min(Math.floor(trailLen / dt), 48);
      const maxI = i0;
      const minI = Math.max(0, maxI - backSteps);
      const stepStride = Math.max(1, Math.ceil((maxI - minI + 1) / maxTrailPts));
      trail = [];
      for (let idx = minI; idx <= maxI; idx += stepStride) {
        const pt = p.hist[idx];
        const ageBack = (fi - idx) * dt;
        trail.push({ p: pt, f: clamp(1 - ageBack / trailLen, 0, 1) });
      }
      if (!trail.length || Math.hypot(trail[trail.length - 1].p[0] - pos[0], trail[trail.length - 1].p[1] - pos[1], trail[trail.length - 1].p[2] - pos[2]) > 1e-4) {
        trail.push({ p: pos, f: 1 });
      }
    }
    out.push({
      p: pos, v, size: size * (0.85 + ((p.birth * 13.7 + 0.3) % 1) * 0.3),
      color, alpha, life01: u, trail, hits: p.hits,
      secondary: p.secondary, emitter: p.emitterName,
    });
  }
  return { particles: out, trail: sim.trail, collision: sim.collision, stats: sim.stats };
}
