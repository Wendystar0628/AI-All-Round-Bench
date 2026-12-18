// Deterministic Seeded Fixed-Timestep Particle Simulator
// - Random-access checkpoint cache so scrubbing, jumping, reversing, and Motion Blur
//   multi-sampling ALWAYS return the exact identical state and NEVER double-advance!
// - Multi-emitter sources: point, curve (path), deformed mesh surface, node geometry!
// - Forces: gravity, directional, attract/repel, AND shared Spatial Fields (same as 2.8 deformation!)
// - Collisions: moving planes, AABB/solid bounds, AND exact deformed mesh triangle proximity!
//   Reacts with surface normal bounce, friction, relative velocity, color/life shift & secondary sparks!
// - Ribbon trails stored directly in particle ring history!

import { createRng, hashString } from '../core/random.js';
import { clamp, lerp, v3, m4, rayTriangle } from '../core/math.js';
import { hexToRgb, lerpColor } from '../core/color.js';
import { evalProp, getLayerWorldMatrix } from '../anim/eval.js';
import { gatherFields, evaluateFieldStack } from '../geom/fields.js';
import { buildMeshSurfaceSampler } from '../geom/deform.js';
import { samplePointOnPolylines } from '../geom/path2d.js';
import { getLayerById } from '../model/schema.js';

const _simCache = new Map(); // layerId -> { sig, step, checkpoints: Map<tick, State>, lastTick, lastState }

export function invalidateParticleCache(layerId = null) {
  if (layerId) _simCache.delete(layerId);
  else _simCache.clear();
}

function cloneParticles(list) {
  return list.map((p) => ({
    x: p.x, y: p.y, z: p.z,
    vx: p.vx, vy: p.vy, vz: p.vz,
    age: p.age,
    maxLife: p.maxLife,
    sizeStart: p.sizeStart,
    sizeEnd: p.sizeEnd,
    c0: p.c0, c1: p.c1, c2: p.c2,
    a0: p.a0, a1: p.a1,
    bounces: p.bounces,
    isSecondary: p.isSecondary,
    trail: p.trail.map((pt) => [pt[0], pt[1], pt[2]]),
    hitColor: p.hitColor,
    emIndex: p.emIndex,
  }));
}

function makeRngState(seed) {
  return { s: (seed >>> 0) || 0x12345678 };
}

function nextRand(rs) {
  let a = (rs.s = (rs.s + 0x6d2b79f5) >>> 0);
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

// Compute a deterministic structural signature so edits to emitters/forces/collisions/fields reset simulation!
function computeSimSignature(comp, layer) {
  const pd = layer.particleData;
  return JSON.stringify({
    seed: pd.seed,
    max: pd.maxParticles,
    step: pd.simStep,
    emitters: pd.emitters,
    forces: pd.forces,
    fieldIds: pd.fieldIds,
    collisions: pd.collisions,
    trailLen: pd.trail?.length,
    inPoint: layer.inPoint,
  });
}

// Transform a surface normal by inverse-transpose of a column-major 4x4 matrix (exact under non-uniform scale!)
function transformNormalByInv(inv, n) {
  return v3.norm([
    inv[0] * n[0] + inv[1] * n[1] + inv[2] * n[2],
    inv[4] * n[0] + inv[5] * n[1] + inv[6] * n[2],
    inv[8] * n[0] + inv[9] * n[1] + inv[10] * n[2],
  ]);
}

// Compute emitter velocity by finite difference of its world position
function getEmitterWorldInfo(comp, layer, emitter, time, meshProvider) {
  const wm = getLayerWorldMatrix(comp, layer, time);
  const off = emitter.offset ? evalProp(comp, layer, 'emitter.offset', emitter.offset, time) : [0, 0, 0];
  let center = m4.transformPoint(wm, off);
  let srcLayer = emitter.sourceLayerId ? getLayerById(comp, emitter.sourceLayerId) : null;
  let srcWM = srcLayer ? getLayerWorldMatrix(comp, srcLayer, time) : wm;
  let srcInv = m4.invert(srcWM);

  if (srcLayer) {
    center = m4.transformPoint(srcWM, off);
  }

  // Velocity by backward finite difference
  const dt = 1 / 60;
  const prevT = Math.max(0, time - dt);
  const pWM = srcLayer ? getLayerWorldMatrix(comp, srcLayer, prevT) : getLayerWorldMatrix(comp, layer, prevT);
  const pOff = emitter.offset ? evalProp(comp, layer, 'emitter.offset', emitter.offset, prevT) : off;
  const prevCenter = m4.transformPoint(pWM, pOff);
  const vel = v3.scale(v3.sub(center, prevCenter), 1 / dt);

  let mesh = null;
  let sampler = null;
  if ((emitter.sourceType === 'surface' || emitter.sourceType === 'node') && meshProvider) {
    mesh = meshProvider(emitter, time);
    if (mesh && mesh.positions.length > 0) {
      sampler = buildMeshSurfaceSampler(mesh);
    }
  }

  return { center, vel, srcWM, srcInv, sampler, mesh };
}

function buildCollisionColliders(comp, pd, time, meshProvider) {
  const out = [];
  for (const col of pd.collisions || []) {
    if (col.enabled === false) continue;
    if (col.type === 'plane') {
      let pt = col.point || [0, -240, 0];
      let n = v3.norm(col.normal || [0, 1, 0]);
      let vel = [0, 0, 0];
      let inv = null;
      const localOff = col.localOffset || [0, 0, 0];
      if (col.layerId) {
        const l = getLayerById(comp, col.layerId);
        if (l) {
          const wm = getLayerWorldMatrix(comp, l, time);
          inv = m4.invert(wm);
          pt = m4.transformPoint(wm, localOff);
          n = transformNormalByInv(inv, col.normal || [0, 1, 0]);
          const prevWM = getLayerWorldMatrix(comp, l, Math.max(0, time - 1 / 60));
          const prevPt = m4.transformPoint(prevWM, localOff);
          vel = v3.scale(v3.sub(pt, prevPt), 60);
        }
      }
      out.push({
        type: 'plane',
        point: pt,
        normal: n,
        inv,
        localOffset: localOff,
        vel,
        sizeX: col.sizeX ?? 2000,
        sizeZ: col.sizeZ ?? 2000,
        bounce: col.bounce ?? 0.45,
        friction: col.friction ?? 0.35,
        colorShift: col.colorShift ? hexToRgb(col.colorShift) : null,
        lifeMul: col.lifeMul ?? 1.0,
        secondaryCount: col.secondaryCount ?? 0,
      });
    } else if (col.type === 'box' || col.type === 'solid') {
      const l = col.layerId ? getLayerById(comp, col.layerId) : null;
      const mesh = meshProvider ? meshProvider(col, time) : null;
      if (l && mesh && mesh.bounds) {
        const wm = getLayerWorldMatrix(comp, l, time);
        const inv = m4.invert(wm);
        const prevWM = getLayerWorldMatrix(comp, l, Math.max(0, time - 1 / 60));
        const pCenter = m4.transformPoint(wm, mesh.bounds.center);
        const prevCenter = m4.transformPoint(prevWM, mesh.bounds.center);
        out.push({
          type: 'solidMesh',
          wm,
          prevWM,
          inv,
          mesh,
          bounds: mesh.bounds,
          vel: v3.scale(v3.sub(pCenter, prevCenter), 60),
          bounce: col.bounce ?? 0.5,
          friction: col.friction ?? 0.25,
          colorShift: col.colorShift ? hexToRgb(col.colorShift) : null,
          lifeMul: col.lifeMul ?? 0.9,
          secondaryCount: col.secondaryCount ?? 0,
        });
      }
    }
  }
  return out;
}

// Sample random direction within a cone around `dir`
function sampleCone(dir, coneAngleDeg, rs) {
  const n = v3.norm(dir);
  const coneRad = (Math.max(0, Math.min(180, coneAngleDeg)) * Math.PI) / 180;
  const cosTheta = lerp(1, Math.cos(coneRad), nextRand(rs));
  const sinTheta = Math.sqrt(Math.max(0, 1 - cosTheta * cosTheta));
  const phi = nextRand(rs) * Math.PI * 2;
  // Build orthonormal basis (t, b, n)
  const up = Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const t = v3.norm(v3.cross(up, n));
  const b = v3.cross(n, t);
  return [
    t[0] * (Math.cos(phi) * sinTheta) + b[0] * (Math.sin(phi) * sinTheta) + n[0] * cosTheta,
    t[1] * (Math.cos(phi) * sinTheta) + b[1] * (Math.sin(phi) * sinTheta) + n[1] * cosTheta,
    t[2] * (Math.cos(phi) * sinTheta) + b[2] * (Math.sin(phi) * sinTheta) + n[2] * cosTheta,
  ];
}

// Public entry: evaluate particle layer at EXACT target time `targetTime` deterministically!
// `meshProvider(emitterOrCollider, t)` supplies the live deformed mesh at time `t`.
// `curveProvider(emitter, t)` supplies polylines if sourceType === 'curve'.
export function evaluateParticlesAtTime(comp, layer, targetTime, meshProvider = null, curveProvider = null, extraKey = '') {
  const pd = layer.particleData;
  if (!pd || !layer.enabled) return [];

  const dt = Math.max(1 / 120, Math.min(1 / 30, pd.simStep || 1 / 60));
  const startT = layer.inPoint ?? 0;
  if (targetTime < startT - 1e-5) return [];

  const maxTicks = Math.max(0, Math.floor((targetTime - startT) / dt + 1e-5));
  const sig = computeSimSignature(comp, layer) + '|' + extraKey;
  let cache = _simCache.get(layer.id);
  if (!cache || cache.sig !== sig) {
    cache = {
      sig,
      step: dt,
      checkpoints: new Map(), // every 15 ticks (0.25s)
      lastTick: -1,
      lastState: null,
    };
    _simCache.set(layer.id, cache);
  }

  // Find nearest cached state <= maxTicks (NEVER mutating future or past checkpoints!)
  let curTick = -1;
  let state = null;
  if (cache.lastTick <= maxTicks && cache.lastState) {
    curTick = cache.lastTick;
    state = {
      particles: cloneParticles(cache.lastState.particles),
      rs: { s: cache.lastState.rs.s },
      accum: cache.lastState.accum.slice(),
      firedBursts: new Set(cache.lastState.firedBursts),
    };
  } else {
    // Search checkpoints descending
    let bestTick = -1;
    for (const [tk] of cache.checkpoints) {
      if (tk <= maxTicks && tk > bestTick) bestTick = tk;
    }
    if (bestTick >= 0) {
      const cp = cache.checkpoints.get(bestTick);
      curTick = bestTick;
      state = {
        particles: cloneParticles(cp.particles),
        rs: { s: cp.rs.s },
        accum: cp.accum.slice(),
        firedBursts: new Set(cp.firedBursts),
      };
    } else {
      curTick = -1;
      state = {
        particles: [],
        rs: makeRngState((pd.seed ?? 42) + hashString(layer.id)),
        accum: (pd.emitters || []).map(() => 0),
        firedBursts: new Set(),
      };
    }
  }

  const maxP = Math.max(50, pd.maxParticles ?? 1600);
  const trailLen = Math.max(1, Math.min(20, pd.trail?.length ?? 8));
  const checkStep = 15;

  const spawnParticle = (em, emIdx, pos, dir, speedMul = 1, isSecondary = false, customLife = null, customSize = null, customColors = null) => {
    if (state.particles.length >= maxP) return;
    const spdBase = typeof em.speed === 'object' ? evalProp(comp, layer, 'em.speed', em.speed, startT + curTick * dt) : (em.speed ?? 260);
    const spd = spdBase * speedMul * (1 + (nextRand(state.rs) - 0.5) * 2 * (em.speedSpread ?? 0.35));
    const lifeBase = customLife ?? (typeof em.life === 'object' ? evalProp(comp, layer, 'em.life', em.life, startT + curTick * dt) : (em.life ?? 1.6));
    const maxLife = Math.max(0.1, lifeBase * (1 + (nextRand(state.rs) - 0.5) * 2 * (em.lifeSpread ?? 0.3)));
    const c0 = customColors?.c0 || hexToRgb(em.colorStart || '#fff3c4');
    const c1 = customColors?.c1 || hexToRgb(em.colorMid || '#ff7a18');
    const c2 = customColors?.c2 || hexToRgb(em.colorEnd || '#6b1408');
    const sz = customSize ?? (em.sizeStart ?? 7);
    state.particles.push({
      x: pos[0], y: pos[1], z: pos[2],
      vx: dir[0] * spd, vy: dir[1] * spd, vz: dir[2] * spd,
      age: 0,
      maxLife,
      sizeStart: sz,
      sizeEnd: isSecondary ? sz * 0.15 : (em.sizeEnd ?? 1.5),
      c0, c1, c2,
      a0: em.alphaStart ?? 1,
      a1: em.alphaEnd ?? 0,
      bounces: 0,
      isSecondary,
      trail: [[pos[0], pos[1], pos[2]]],
      hitColor: null,
      emIndex: emIdx,
    });
  };

  while (curTick < maxTicks) {
    curTick++;
    const t = startT + curTick * dt;
    const fields = gatherFields(comp, pd.fieldIds, t);
    const colliders = buildCollisionColliders(comp, pd, t, meshProvider);

    // 1. Emitters: continuous rate + exact timed bursts (single-trigger via firedBursts set!)
    (pd.emitters || []).forEach((em, emIdx) => {
      if (em.enabled === false) return;
      const rate = Math.max(0, evalProp(comp, layer, `emitter.${emIdx}.rate`, em.rate, t));
      const baseDir = v3.norm(evalProp(comp, layer, `emitter.${emIdx}.direction`, em.direction, t));
      const info = getEmitterWorldInfo(comp, layer, em, t, meshProvider);
      const curvePolys = em.sourceType === 'curve' && curveProvider ? curveProvider(em, t) : null;

      const emitOne = (overrideCenter = null, overrideSpeed = 1, overrideCone = null) => {
        let pos = overrideCenter || info.center;
        let emitDir = baseDir;
        if (!overrideCenter) {
          if (info.sampler) {
            const s = info.sampler(nextRand(state.rs), nextRand(state.rs), nextRand(state.rs));
            pos = m4.transformPoint(info.srcWM, s.position);
            const wn = transformNormalByInv(info.srcInv, s.normal);
            emitDir = v3.norm(v3.lerp(wn, baseDir, 0.35));
          } else if (curvePolys && curvePolys.length > 0) {
            const s = samplePointOnPolylines(curvePolys, nextRand(state.rs));
            pos = m4.transformPoint(info.srcWM, [s.point[0], s.point[1], 0]);
            const wn = transformNormalByInv(info.srcInv, [s.normal[0], s.normal[1], 0.4]);
            emitDir = v3.norm(v3.lerp(wn, baseDir, 0.35));
          }
        }
        const d = sampleCone(emitDir, overrideCone ?? (em.coneAngle ?? 60), state.rs);
        const inheritV = em.inheritVelocity ?? 0.3;
        const pInit = spawnParticle(em, emIdx, pos, d, overrideSpeed);
        if (state.particles.length > 0 && inheritV > 0) {
          const last = state.particles[state.particles.length - 1];
          last.vx += info.vel[0] * inheritV;
          last.vy += info.vel[1] * inheritV;
          last.vz += info.vel[2] * inheritV;
        }
      };

      // Continuous emission
      state.accum[emIdx] = (state.accum[emIdx] || 0) + rate * dt;
      while (state.accum[emIdx] >= 1) {
        state.accum[emIdx] -= 1;
        emitOne();
      }

      // Timed bursts (trigger ONCE cleanly!)
      for (const burst of em.bursts || []) {
        const bKey = `${emIdx}:${burst.id || burst.time}`;
        if (!state.firedBursts.has(bKey) && t >= burst.time - 1e-4) {
          state.firedBursts.add(bKey);
          const count = Math.min(maxP, Math.max(0, Math.round(burst.count ?? 80)));
          const bCenter = burst.center ? m4.transformPoint(info.srcWM, burst.center) : null;
          for (let k = 0; k < count; k++) {
            const jitter = bCenter && burst.spread
              ? [
                  bCenter[0] + (nextRand(state.rs) - 0.5) * burst.spread,
                  bCenter[1] + (nextRand(state.rs) - 0.5) * burst.spread,
                  bCenter[2] + (nextRand(state.rs) - 0.5) * (burst.spreadZ ?? burst.spread * 0.6),
                ]
              : bCenter;
            emitOne(jitter, burst.speedMul ?? 1.0, burst.coneAngle);
          }
        }
      }
    });

    // 2. Step physics for all alive particles
    const alive = [];
    const secondaryQueue = [];

    for (let i = 0; i < state.particles.length; i++) {
      const p = state.particles[i];
      p.age += dt;
      if (p.age >= p.maxLife) continue;

      let ax = 0, ay = 0, az = 0;
      // Classical forces (gravity, directional, attract/repel)
      for (const f of pd.forces || []) {
        if (f.enabled === false) continue;
        if (f.type === 'gravity' || f.type === 'directional') {
          const vec = f.vector || [0, -520, 0];
          const s = f.strength ?? 1;
          ax += vec[0] * s; ay += vec[1] * s; az += vec[2] * s;
        } else if (f.type === 'attract' || f.type === 'repel') {
          const c = f.center || [0, 0, 0];
          const dx = c[0] - p.x, dy = c[1] - p.y, dz = c[2] - p.z;
          const d2 = dx * dx + dy * dy + dz * dz + 400;
          const d = Math.sqrt(d2);
          const sign = f.type === 'repel' ? -1 : 1;
          const s = (f.strength ?? 120000) * sign / d2;
          ax += (dx / d) * s; ay += (dy / d) * s; az += (dz / d) * s;
        }
      }

      // Shared Spatial Fields (same engine as mesh vertex deformation!)
      if (fields.length > 0) {
        const { force } = evaluateFieldStack(fields, [p.x, p.y, p.z], t);
        ax += force[0] * 14.0;
        ay += force[1] * 14.0;
        az += force[2] * 14.0;
      }

      const em = pd.emitters?.[p.emIndex];
      const drag = Math.max(0, em?.drag ?? 0.45);
      const damp = Math.exp(-drag * dt);
      p.vx = (p.vx + ax * dt) * damp;
      p.vy = (p.vy + ay * dt) * damp;
      p.vz = (p.vz + az * dt) * damp;

      const prevX = p.x, prevY = p.y, prevZ = p.z;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;

      // 3. Collisions against moving planes and deformed solid bounds
      for (const col of colliders) {
        if (col.type === 'plane') {
          const relPrev = (prevX - col.point[0]) * col.normal[0] + (prevY - col.point[1]) * col.normal[1] + (prevZ - col.point[2]) * col.normal[2];
          const relCurr = (p.x - col.point[0]) * col.normal[0] + (p.y - col.point[1]) * col.normal[1] + (p.z - col.point[2]) * col.normal[2];
          if (relPrev >= -15 && relCurr < 0) {
            // Check plane extent in local space when attached to a layer (handles tilted/rotated planes)
            let inBounds = false;
            if (col.inv) {
              const lp = m4.transformPoint(col.inv, [p.x, p.y, p.z]);
              inBounds =
                Math.abs(lp[0] - col.localOffset[0]) <= col.sizeX * 0.5 &&
                Math.abs(lp[2] - col.localOffset[2]) <= col.sizeZ * 0.5;
            } else {
              inBounds = Math.abs(p.x - col.point[0]) <= col.sizeX * 0.5 && Math.abs(p.z - col.point[2]) <= col.sizeZ * 0.5;
            }
            if (inBounds) {
              const push = -relCurr + 1.5;
              p.x += col.normal[0] * push;
              p.y += col.normal[1] * push;
              p.z += col.normal[2] * push;
              // Relative velocity bounce + tangential friction
              const rvx = p.vx - col.vel[0], rvy = p.vy - col.vel[1], rvz = p.vz - col.vel[2];
              const vn = rvx * col.normal[0] + rvy * col.normal[1] + rvz * col.normal[2];
              if (vn < 0) {
                const tx = rvx - col.normal[0] * vn;
                const ty = rvy - col.normal[1] * vn;
                const tz = rvz - col.normal[2] * vn;
                const fric = Math.max(0, 1 - col.friction);
                const bounceScale = col.bounce * (0.7 + nextRand(state.rs) * 0.5);
                p.vx = col.vel[0] + tx * fric - col.normal[0] * vn * bounceScale;
                p.vy = col.vel[1] + ty * fric - col.normal[1] * vn * bounceScale;
                p.vz = col.vel[2] + tz * fric - col.normal[2] * vn * bounceScale;
                p.bounces++;
                if (col.colorShift) p.hitColor = col.colorShift;
                p.maxLife *= col.lifeMul;
                if (!p.isSecondary && p.bounces === 1 && col.secondaryCount > 0 && Math.abs(vn) > 140) {
                  for (let s = 0; s < col.secondaryCount; s++) {
                    secondaryQueue.push({ pos: [p.x, p.y, p.z], normal: col.normal, emIdx: p.emIndex, speed: Math.abs(vn) * 0.55 });
                  }
                }
              }
            }
          }
        } else if (col.type === 'solidMesh') {
          // Exact segment-vs-deformed-triangle mesh collision (holes let particles pass cleanly through!)
          const lpPrev = m4.transformPoint(col.inv, [prevX, prevY, prevZ]);
          const lpCurr = m4.transformPoint(col.inv, [p.x, p.y, p.z]);
          const mn = col.bounds.min, mx = col.bounds.max;
          const pad = 4;
          const sMinX = Math.min(lpPrev[0], lpCurr[0]), sMaxX = Math.max(lpPrev[0], lpCurr[0]);
          const sMinY = Math.min(lpPrev[1], lpCurr[1]), sMaxY = Math.max(lpPrev[1], lpCurr[1]);
          const sMinZ = Math.min(lpPrev[2], lpCurr[2]), sMaxZ = Math.max(lpPrev[2], lpCurr[2]);
          if (
            sMaxX < mn[0] - pad || sMinX > mx[0] + pad ||
            sMaxY < mn[1] - pad || sMinY > mx[1] + pad ||
            sMaxZ < mn[2] - pad || sMinZ > mx[2] + pad
          ) {
            continue;
          }
          const seg = v3.sub(lpCurr, lpPrev);
          const segLen = v3.len(seg);
          if (segLen < 1e-4) continue;
          const segDir = v3.scale(seg, 1 / segLen);
          const pos = col.mesh.positions;
          const idx = col.mesh.indices;
          // Cached flat per-triangle bounding boxes (6 floats per tri) for 10x faster collision!
          let triBBox = col.mesh._triBBox;
          if (!triBBox || triBBox.length !== (idx.length / 3) * 6) {
            const tc = idx.length / 3;
            triBBox = new Float32Array(tc * 6);
            for (let ti = 0; ti < tc; ti++) {
              const ia = idx[ti * 3] * 3, ib = idx[ti * 3 + 1] * 3, ic = idx[ti * 3 + 2] * 3;
              const o = ti * 6;
              triBBox[o]     = Math.min(pos[ia], pos[ib], pos[ic]);
              triBBox[o + 1] = Math.max(pos[ia], pos[ib], pos[ic]);
              triBBox[o + 2] = Math.min(pos[ia + 1], pos[ib + 1], pos[ic + 1]);
              triBBox[o + 3] = Math.max(pos[ia + 1], pos[ib + 1], pos[ic + 1]);
              triBBox[o + 4] = Math.min(pos[ia + 2], pos[ib + 2], pos[ic + 2]);
              triBBox[o + 5] = Math.max(pos[ia + 2], pos[ib + 2], pos[ic + 2]);
            }
            col.mesh._triBBox = triBBox;
          }
          let bestHit = null;
          const triCount = idx.length / 3;
          for (let ti = 0; ti < triCount; ti++) {
            const o = ti * 6;
            if (triBBox[o + 1] < sMinX - 1 || triBBox[o] > sMaxX + 1) continue;
            if (triBBox[o + 3] < sMinY - 1 || triBBox[o + 2] > sMaxY + 1) continue;
            if (triBBox[o + 5] < sMinZ - 1 || triBBox[o + 4] > sMaxZ + 1) continue;
            const ia = idx[ti * 3] * 3, ib = idx[ti * 3 + 1] * 3, ic = idx[ti * 3 + 2] * 3;
            const h = rayTriangle(
              lpPrev, segDir,
              [pos[ia], pos[ia + 1], pos[ia + 2]],
              [pos[ib], pos[ib + 1], pos[ib + 2]],
              [pos[ic], pos[ic + 1], pos[ic + 2]],
              true
            );
            if (h && h.t >= 0 && h.t <= segLen + 0.5) {
              if (!bestHit || h.t < bestHit.t) bestHit = h;
            }
          }
          if (bestHit) {
            let ln = bestHit.normal;
            // Ensure hit normal opposes incoming particle direction
            if (v3.dot(ln, segDir) > 0) ln = [-ln[0], -ln[1], -ln[2]];
            const hitLocal = v3.add(lpPrev, v3.scale(segDir, Math.max(0, bestHit.t - 0.5)));
            const pushedLocal = v3.add(hitLocal, v3.scale(ln, 2.2));
            const wp = m4.transformPoint(col.wm, pushedLocal);
            const wn = transformNormalByInv(col.inv, ln);
            const prevHitWorld = col.prevWM ? m4.transformPoint(col.prevWM, hitLocal) : null;
            const surfVel = prevHitWorld ? v3.scale(v3.sub(m4.transformPoint(col.wm, hitLocal), prevHitWorld), 60) : col.vel;
            p.x = wp[0]; p.y = wp[1]; p.z = wp[2];
            const rvx = p.vx - surfVel[0], rvy = p.vy - surfVel[1], rvz = p.vz - surfVel[2];
            const vn = rvx * wn[0] + rvy * wn[1] + rvz * wn[2];
            if (vn < 0) {
              const tx = rvx - wn[0] * vn, ty = rvy - wn[1] * vn, tz = rvz - wn[2] * vn;
              const fric = Math.max(0, 1 - col.friction);
              p.vx = surfVel[0] + tx * fric - wn[0] * vn * col.bounce;
              p.vy = surfVel[1] + ty * fric - wn[1] * vn * col.bounce;
              p.vz = surfVel[2] + tz * fric - wn[2] * vn * col.bounce;
              p.bounces++;
              if (col.colorShift) p.hitColor = col.colorShift;
              p.maxLife *= col.lifeMul;
              if (!p.isSecondary && p.bounces === 1 && col.secondaryCount > 0 && Math.abs(vn) > 120) {
                for (let s = 0; s < col.secondaryCount; s++) {
                  secondaryQueue.push({ pos: [p.x, p.y, p.z], normal: wn, emIdx: p.emIndex, speed: Math.abs(vn) * 0.5 });
                }
              }
            }
          }
        }
      }

      // Record ribbon trail history
      p.trail.unshift([p.x, p.y, p.z]);
      if (p.trail.length > trailLen) p.trail.length = trailLen;
      alive.push(p);
    }

    // Spawn secondary collision sparks!
    for (const sq of secondaryQueue) {
      if (alive.length >= maxP) break;
      const d = sampleCone(sq.normal, 75, state.rs);
      alive.push({
        x: sq.pos[0], y: sq.pos[1], z: sq.pos[2],
        vx: d[0] * sq.speed * (0.5 + nextRand(state.rs) * 0.7),
        vy: d[1] * sq.speed * (0.5 + nextRand(state.rs) * 0.7),
        vz: d[2] * sq.speed * (0.5 + nextRand(state.rs) * 0.7),
        age: 0,
        maxLife: 0.25 + nextRand(state.rs) * 0.35,
        sizeStart: 3.8,
        sizeEnd: 0.6,
        c0: [1.0, 0.96, 0.75], c1: [1.0, 0.6, 0.15], c2: [0.4, 0.08, 0.02],
        a0: 0.95, a1: 0,
        bounces: 1,
        isSecondary: true,
        trail: [sq.pos.slice()],
        hitColor: null,
        emIndex: sq.emIdx,
      });
    }

    state.particles = alive;

    if (curTick % checkStep === 0 && !cache.checkpoints.has(curTick)) {
      // Limit checkpoint count to keep memory bounded
      if (cache.checkpoints.size > 80) {
        const firstKey = cache.checkpoints.keys().next().value;
        cache.checkpoints.delete(firstKey);
      }
      cache.checkpoints.set(curTick, {
        particles: cloneParticles(state.particles),
        rs: { s: state.rs.s },
        accum: state.accum.slice(),
        firedBursts: new Set(state.firedBursts),
      });
    }
  }

  cache.lastTick = curTick;
  cache.lastState = {
    particles: cloneParticles(state.particles),
    rs: { s: state.rs.s },
    accum: state.accum.slice(),
    firedBursts: new Set(state.firedBursts),
  };

  // Compute render-ready color/size/alpha interpolation (no side-effect mutation!)
  return state.particles.map((p) => {
    const u = clamp(p.age / p.maxLife, 0, 1);
    let col;
    if (p.hitColor) {
      col = lerpColor(p.hitColor, p.c2, clamp((u - 0.1) / 0.9, 0, 1));
    } else if (u < 0.45) {
      col = lerpColor(p.c0, p.c1, u / 0.45);
    } else {
      col = lerpColor(p.c1, p.c2, (u - 0.45) / 0.55);
    }
    const size = lerp(p.sizeStart, p.sizeEnd, u);
    const alpha = lerp(p.a0, p.a1, u * u);
    return {
      x: p.x, y: p.y, z: p.z,
      vx: p.vx, vy: p.vy, vz: p.vz,
      size, color: col, alpha,
      trail: p.trail,
      u,
    };
  });
}
