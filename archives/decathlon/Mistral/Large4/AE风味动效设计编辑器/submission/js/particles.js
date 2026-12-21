// particles.js — deterministic particle simulation with emitters, forces, collision, trails
import { mulberry32, clamp, lerp, add3, sub3, scale3, len3, norm3, dot3, cross3 } from './util.js';
import { sampleFields } from './fields.js';
import { evalProp, makeCtx, worldMatrix } from './eval.js';
import { m4apply } from './util.js';

const DT = 1 / 120; // fixed sim step

// sim cache: Map layerId -> { version, frames: [{t, parts: Float32Array...}], maxT }
const simCache = new Map();
let simVersion = 0;
export function invalidateSim() { simVersion++; }
export function getSimVersion() { return simVersion; }

// colliders: built per (comp, t-independent geometry version); each = {triangles: [[a,b,c]...], grid: Map}
export function buildColliders(comp, project, t, getMeshWorld) {
  const cols = [];
  for (const layer of comp.layers) {
    if (layer.type !== 'geo3d' || !layer.content.collideWith) continue;
    if (!layer.enabled) continue;
    const mesh = getMeshWorld(layer, t);
    if (mesh) cols.push(meshToCollider(mesh));
  }
  return cols;
}
export function meshToCollider(mesh) {
  const tris = [];
  const p = mesh.positions;
  for (let i = 0; i < mesh.indices.length; i += 3) {
    const a = mesh.indices[i] * 3, b = mesh.indices[i + 1] * 3, c = mesh.indices[i + 2] * 3;
    tris.push([[p[a], p[a + 1], p[a + 2]], [p[b], p[b + 1], p[b + 2]], [p[c], p[c + 1], p[c + 2]]]);
  }
  // spatial hash
  const grid = new Map();
  const cell = 50;
  const key = (x, y, z) => `${Math.floor(x / cell)},${Math.floor(y / cell)},${Math.floor(z / cell)}`;
  tris.forEach((tri, i) => {
    const xs = tri.map(v => v[0]), ys = tri.map(v => v[1]), zs = tri.map(v => v[2]);
    const x0 = Math.floor(Math.min(...xs) / cell), x1 = Math.floor(Math.max(...xs) / cell);
    const y0 = Math.floor(Math.min(...ys) / cell), y1 = Math.floor(Math.max(...ys) / cell);
    const z0 = Math.floor(Math.min(...zs) / cell), z1 = Math.floor(Math.max(...zs) / cell);
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) {
      const k = `${x},${y},${z}`;
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k).push(i);
    }
  });
  return { tris, grid, cell };
}
function collideAt(col, p, vel) {
  // returns {normal, point} or null; checks triangles near p
  const k = `${Math.floor(p[0] / col.cell)},${Math.floor(p[1] / col.cell)},${Math.floor(p[2] / col.cell)}`;
  const cand = new Set();
  for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
    const kk = `${Math.floor(p[0] / col.cell) + dx},${Math.floor(p[1] / col.cell) + dy},${Math.floor(p[2] / col.cell) + dz}`;
    const arr = col.grid.get(kk);
    if (arr) for (const i of arr) cand.add(i);
  }
  let best = null;
  for (const i of cand) {
    const [a, b, c] = col.tris[i];
    const hit = rayTri(p, vel, a, b, c);
    if (hit && (!best || hit.t < best.t)) best = hit;
  }
  return best;
}
function rayTri(o, d, a, b, c) {
  const e1 = sub3(b, a), e2 = sub3(c, a);
  const h = cross3(d, e2);
  const det = dot3(e1, h);
  if (Math.abs(det) < 1e-9) return null;
  const f = 1 / det;
  const s = sub3(o, a);
  const u = f * dot3(s, h);
  if (u < 0 || u > 1) return null;
  const q = cross3(s, e1);
  const v = f * dot3(d, q);
  if (v < 0 || u + v > 1) return null;
  const t = f * dot3(e2, q);
  if (t < 0) return null;
  const n = norm3(cross3(e1, e2));
  return { t, normal: dot3(n, d) < 0 ? n : scale3(n, -1), point: add3(o, scale3(d, t)) };
}

// sample emitter source points at time t (world space)
export function sampleEmitterSource(layer, comp, project, t, getMeshWorld, n, rng) {
  const ctx = makeCtx(project, comp, layer, t);
  const ct = layer.content;
  const wm = worldMatrix(ctx, layer, t);
  const pts = [];
  const src = ct.source || 'point';
  if (src === 'point') {
    for (let i = 0; i < n; i++) pts.push({ p: m4apply(wm, [0, 0, 0]), n: m4apply(wm, [0, 0, 1]) });
  } else if (src === 'curve') {
    const ref = comp.layers.find(l => l.id === ct.sourceRefId);
    if (ref && ref.type === 'shape') {
      // use first path of the shape layer
      const pathItem = (function find(items) { for (const it of items) { if (it.type === 'path') return it; if (it.type === 'group') { const r = find(it.items); if (r) return r; } } return null; })(ref.content.items);
      if (pathItem) {
        const path = evalProp(ctx, pathItem.shape, t);
        if (path && path.pts) {
          const { flattenPath, polyLength, pointAtLength } = { flattenPath: null, polyLength: null, pointAtLength: null };
          // lazy import avoided; inline simple sampling:
          const pts2 = [];
          const P = path.pts, N = P.length;
          const segs = path.closed ? N : N - 1;
          for (let i = 0; i < segs; i++) {
            const a = P[i], b = P[(i + 1) % N];
            for (let j = 0; j < 8; j++) {
              const u = j / 8, u2 = 1 - u;
              const p0 = a.p, p1 = [a.p[0] + a.so[0], a.p[1] + a.so[1]], p3 = b.p, p2 = [b.p[0] + b.si[0], b.p[1] + b.si[1]];
              pts2.push([u2*u2*u2*p0[0] + 3*u2*u2*u*p1[0] + 3*u2*u*u*p2[0] + u*u*u*p3[0], u2*u2*u2*p0[1] + 3*u2*u2*u*p1[1] + 3*u2*u*u*p2[1] + u*u*u*p3[1]]);
            }
          }
          const L = pts2.length;
          for (let i = 0; i < n; i++) {
            const p = pts2[Math.floor(rng() * L) % L];
            pts.push({ p: m4apply(wm, [p[0], p[1], 0]), n: m4apply(wm, [0, 0, 1]) });
          }
        }
      }
    }
  } else if (src === 'surface') {
    const ref = comp.layers.find(l => l.id === ct.sourceRefId);
    const mesh = ref ? getMeshWorld(ref, t) : null;
    if (mesh && mesh.positions.length) {
      // build triangle area list
      const p = mesh.positions;
      const tris = [];
      let total = 0;
      for (let i = 0; i < mesh.indices.length; i += 3) {
        const a = mesh.indices[i] * 3, b = mesh.indices[i + 1] * 3, c = mesh.indices[i + 2] * 3;
        const A = [p[a], p[a + 1], p[a + 2]], B = [p[b], p[b + 1], p[b + 2]], C = [p[c], p[c + 1], p[c + 2]];
        const ar = len3(cross3(sub3(B, A), sub3(C, A))) / 2;
        tris.push({ A, B, C, ar, acc: total });
        total += ar;
      }
      for (let i = 0; i < n; i++) {
        let r = rng() * total, tri = tris[tris.length - 1];
        for (const t2 of tris) { if (r >= t2.acc && r < t2.acc + t2.ar) { tri = t2; break; } }
        const u = rng(), v = rng();
        const su = Math.sqrt(u);
        const w0 = 1 - su, w1 = su * (1 - v), w2 = su * v;
        const P = add3(add3(scale3(tri.A, w0), scale3(tri.B, w1)), scale3(tri.C, w2));
        const N = norm3(cross3(sub3(tri.B, tri.A), sub3(tri.C, tri.A)));
        pts.push({ p: P, n: N });
      }
    }
  }
  return pts;
}

// simulate particle layer up to time t (deterministic). Returns {parts: [...], } where part = {pos, vel, age, life, size, seed, alive, trail:[]}
export function simulateParticles(layer, comp, project, t, getMeshWorld, colliders, fields) {
  const key = layer.id;
  let entry = simCache.get(key);
  if (!entry || entry.version !== simVersion) { entry = { version: simVersion, frames: [], maxT: -1 }; simCache.set(key, entry); }
  const targetStep = Math.floor(t / DT);
  if (entry.maxT > targetStep) {
    // resimulate from scratch (seek backward)
    entry.frames = []; entry.maxT = -1;
  }
  const ctx = makeCtx(project, comp, layer, t);
  const ct = layer.content;
  const rate = Math.max(0, evalProp(ctx, ct.rate, t));
  const life = Math.max(0.05, evalProp(ctx, ct.life, t));
  const seed = Math.round(evalProp(ctx, ct.seed, t) || 1);
  const speed = evalProp(ctx, ct.speed, t);
  const spread = (evalProp(ctx, ct.dirSpread, t) || 0) * Math.PI / 180;
  const gravity = evalProp(ctx, ct.gravity, t) || [0, 0, 0];
  const drag = Math.max(0, evalProp(ctx, ct.drag, t) || 0);
  const restitution = clamp(evalProp(ctx, ct.restitution, t), 0, 1);
  const friction = clamp(evalProp(ctx, ct.friction, t), 0, 1);
  const doCollide = !!ct.collide;
  const onCollide = ct.onCollide || 'bounce';
  const sizeStart = evalProp(ctx, ct.sizeStart, t), sizeEnd = evalProp(ctx, ct.sizeEnd, t);
  const colStart = evalProp(ctx, ct.colorStart, t), colEnd = evalProp(ctx, ct.colorEnd, t);
  const opStart = evalProp(ctx, ct.opacityStart, t), opEnd = evalProp(ctx, ct.opacityEnd, t);
  const trailLen = clamp(evalProp(ctx, ct.trail, t) || 0, 0, 1) * 30 | 0;

  let parts = entry.frames.length ? entry.frames[entry.frames.length - 1].parts : [];
  let emitAcc = entry.emitAcc || 0;
  let step = entry.maxT + 1;
  if (step < 0) step = 0;
  const rng = mulberry32(seed * 7919 + 13);
  // fast-forward rng determinism: re-seed per emission using step index
  while (step <= targetStep) {
    const ts = step * DT;
    const ctxS = makeCtx(project, comp, layer, ts);
    const rateS = Math.max(0, evalProp(ctxS, ct.rate, ts));
    emitAcc += rateS * DT;
    // emission
    while (emitAcc >= 1) {
      emitAcc -= 1;
      const r = mulberry32(seed * 100003 + step * 131 + parts.length * 17);
      const srcs = sampleEmitterSource(layer, comp, project, ts, getMeshWorld, 1, r);
      if (!srcs.length) continue;
      const s = srcs[0];
      const sp = evalProp(ctxS, ct.speed, ts);
      const spd = (evalProp(ctxS, ct.dirSpread, ts) || 0) * Math.PI / 180;
      // direction: normal + random cone
      let dir = s.n && len3(s.n) > 0.5 ? s.n : [0, 1, 0];
      const a1 = r() * Math.PI * 2, a2 = (r() * 2 - 1) * spd;
      const orth = Math.abs(dir[1]) > 0.9 ? [1, 0, 0] : norm3(cross3(dir, [0, 1, 0]));
      const orth2 = cross3(dir, orth);
      dir = norm3(add3(add3(scale3(dir, Math.cos(a2)), scale3(orth, Math.sin(a2) * Math.cos(a1))), scale3(orth2, Math.sin(a2) * Math.sin(a1))));
      parts.push({
        pos: [...s.p], vel: scale3(dir, sp * (0.5 + r())),
        age: 0, life: life * (0.6 + r() * 0.8), seed: r(),
        trail: [], collided: false,
      });
    }
    // integrate
    const grav = evalProp(ctxS, ct.gravity, ts) || [0, 0, 0];
    const dr = Math.max(0, evalProp(ctxS, ct.drag, ts) || 0);
    const f = fields && fields.length ? fields : null;
    for (let i = parts.length - 1; i >= 0; i--) {
      const pt = parts[i];
      pt.age += DT;
      if (pt.age >= pt.life) { parts.splice(i, 1); continue; }
      let acc = [...grav];
      if (f) { const fv = sampleFields(f, pt.pos); acc = add3(acc, fv); }
      pt.vel = add3(pt.vel, scale3(acc, DT));
      pt.vel = scale3(pt.vel, Math.exp(-dr * DT));
      // collision
      if (doCollide && colliders) {
        for (const col of colliders) {
          const hit = collideAt(col, pt.pos, scale3(pt.vel, DT));
          if (hit && hit.t <= 1) {
            const n = hit.normal;
            const vn = dot3(pt.vel, n);
            if (vn < 0) {
              pt.vel = sub3(pt.vel, scale3(n, (1 + restitution) * vn));
              const tan = sub3(pt.vel, scale3(n, dot3(pt.vel, n)));
              pt.vel = sub3(pt.vel, scale3(tan, friction));
              pt.pos = add3(hit.point, scale3(n, 0.5));
            }
            if (onCollide === 'die') { pt.age = pt.life; parts.splice(i, 1); break; }
            if (onCollide === 'color') pt.collided = true;
          }
        }
      }
      pt.pos = add3(pt.pos, scale3(pt.vel, DT));
      if (trailLen > 0) {
        pt.trail.push([...pt.pos]);
        if (pt.trail.length > trailLen) pt.trail.shift();
      }
    }
    entry.frames.push({ t: ts, parts: parts.map(p => ({ ...p, pos: [...p.pos], vel: [...p.vel], trail: p.trail.map(t2 => [...t2]) })) });
    if (entry.frames.length > 4000) entry.frames.splice(0, entry.frames.length - 4000);
    entry.maxT = step;
    step++;
  }
  entry.emitAcc = emitAcc;
  // interpolate between frames for smoothness
  const fi = clamp(targetStep - 0, 0, entry.frames.length - 1);
  const f0 = entry.frames[Math.floor(fi)], f1 = entry.frames[Math.min(entry.frames.length - 1, Math.floor(fi) + 1)];
  if (!f0) return [];
  const u = f1 && f1.t > f0.t ? clamp((t - f0.t) / (f1.t - f0.t), 0, 1) : 0;
  const out = [];
  const n = Math.max(f0.parts.length, f1 ? f1.parts.length : 0);
  for (let i = 0; i < f0.parts.length; i++) {
    const a = f0.parts[i];
    const b = f1 && f1.parts[i];
    const age = lerp(a.age, b ? b.age : a.age, u);
    const lu = clamp(age / a.life, 0, 1);
    out.push({
      pos: b ? [lerp(a.pos[0], b.pos[0], u), lerp(a.pos[1], b.pos[1], u), lerp(a.pos[2], b.pos[2], u)] : a.pos,
      age, life: a.life, lu,
      size: lerp(sizeStart, sizeEnd, lu),
      color: colStart.map((c, k) => lerp(c, colEnd[k], lu)),
      opacity: lerp(opStart, opEnd, lu) / 100,
      trail: a.trail,
    });
  }
  return out;
}
