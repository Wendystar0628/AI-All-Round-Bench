// 粒子系统：确定性固定步长模拟（可任意跳转/倒放重现）、多发射器、力场、碰撞、次级发射、拖尾
import { evalProp, evalWorldM4 } from '../core/eval.js';
import { mulberry32, hashString, clamp, lerp, v3, m4point, m4dir, hexToRgba, mixColor } from '../core/util.js';
import { createProp } from '../core/model.js';
import { uid } from '../core/util.js';
import { getCollisionTriangles, getNodeGeometry, getSolidWorldMesh, getShapeGeometry } from '../geom/service.js';
import { evalFieldVectorRaw } from './fields.js';
import { flattenPath, polylineLength, pointAtLength } from '../geom/path.js';

export function createEmitter(name = '发射器') {
  return {
    id: uid('emitter'), name, enabled: true,
    type: createProp('enum', 'point', { name: '类型', options: [['point', '点'], ['curve', '曲线'], ['surface', '几何表面']] }),
    position: createProp('vector2', [0, 0], { name: '位置' }),
    positionZ: createProp('number', 0, { name: 'Z 位置' }),
    sourceLayer: createProp('string', '', { name: '源图层名' }),
    rate: createProp('number', 100, { name: '速率/秒', min: 0, max: 20000 }),
    velocity: createProp('vector3', [0, -200, 0], { name: '初速度' }),
    spread: createProp('number', 120, { name: '扩散', min: 0, max: 5000 }),
    motionFactor: createProp('number', 1, { name: '跟随发射器运动', min: 0, max: 5, step: 0.1 }),
    sizeScale: createProp('number', 1, { name: '大小系数', min: 0.05, max: 20, step: 0.05 }),
  };
}

const SNAP_FLOATS = 14; // id,x,y,z,vx,vy,vz,age,life,size,r,g,b,a

export class ParticleSim {
  constructor(store, comp, layer) {
    this.store = store;
    this.comp = comp;
    this.layer = layer;
    this.dt = 1 / 120;
    this.maxParticles = 900;
    this.reset();
  }

  reset() {
    this.version = this.store.version;
    this.step = -1;
    this.particles = [];
    this.snapshots = new Map();
    this.nextId = 1;
    const seed = this.evalSystemProp('seed', 0) ?? 1;
    this.rng = mulberry32((hashString(this.layer.id) ^ (seed * 2654435761)) >>> 0);
    this.carry = new Map();
    this.prevEmitterPos = new Map();
    this.prevCollision = new Map();
  }

  invalidate() { this.reset(); }

  evalSystemProp(name, time) {
    return evalProp(this.store.evalCtx, this.comp, this.layer, 'particles.' + name, time);
  }
  evalEmitterProp(emitter, idx, name, time) {
    return evalProp(this.store.evalCtx, this.comp, this.layer, `particles.emitters.${idx}.${name}`, time);
  }

  ensure(time) {
    if (this.version !== this.store.version) this.reset();
    const target = Math.floor(time / this.dt + 1e-6);
    if (target < this.step) this.reset(); // 倒放/跳转：从头确定性重模
    let guard = 0;
    while (this.step < target && guard++ < 100000) {
      this.step++;
      this.simulateStep(this.step);
      this.saveSnapshot(this.step);
    }
  }

  saveSnapshot(step) {
    const arr = new Float32Array(this.particles.length * SNAP_FLOATS);
    this.particles.forEach((p, i) => {
      const o = i * SNAP_FLOATS;
      arr[o] = p.id; arr[o + 1] = p.x; arr[o + 2] = p.y; arr[o + 3] = p.z;
      arr[o + 4] = p.vx; arr[o + 5] = p.vy; arr[o + 6] = p.vz;
      arr[o + 7] = p.age; arr[o + 8] = p.life; arr[o + 9] = p.size;
      arr[o + 10] = p.r; arr[o + 11] = p.g; arr[o + 12] = p.b; arr[o + 13] = p.a;
    });
    this.snapshots.set(step, arr);
    // 限制缓存规模
    if (this.snapshots.size > 4000) {
      const keys = [...this.snapshots.keys()].sort((a, b) => a - b);
      for (let i = 0; i < 1000; i++) this.snapshots.delete(keys[i]);
    }
  }

  simulateStep(step) {
    const ctx = this.store.evalCtx;
    const comp = this.comp, layer = this.layer;
    const t = step * this.dt;
    const dt = this.dt;
    const P = this.layer.particles;
    const gravity = this.evalSystemProp('gravity', t) || [0, 900, 0];
    const drag = this.evalSystemProp('drag', t) ?? 0.4;
    const lifeRange = this.evalSystemProp('lifetime', t) || [0.6, 1.4];
    const sizeRange = this.evalSystemProp('sizeOverLife', t) || [4, 0.5];
    const colorStart = this.evalSystemProp('colorOverLife', t) || [1, 1, 1, 1];
    const colorEnd = this.evalSystemProp('colorOverLifeEnd', t) || [1, 0.3, 0.1, 1];
    const opacityRange = this.evalSystemProp('opacityOverLife', t) || [1, 0];
    const collCfg = P.collision || {};
    const fieldIds = P.fields || [];
    const compFields = (comp.fields || []).filter(f => fieldIds.includes(f.id));
    const worldM4 = evalWorldM4(ctx, comp, layer, t);

    // ---- 发射 ----
    const emitters = P.emitters || [];
    emitters.forEach((em, idx) => {
      if (em.enabled === false) return;
      const rate = this.evalEmitterProp(em, idx, 'rate', t) ?? 0;
      if (rate <= 0) { this.carry.set(em.id, 0); return; }
      const count = rate * dt + (this.carry.get(em.id) || 0);
      const n = Math.floor(count);
      this.carry.set(em.id, count - n);
      const emType = this.evalEmitterProp(em, idx, 'type', t) || 'point';
      const emPos = this.evalEmitterProp(em, idx, 'position', t) || [0, 0];
      const emPosZ = this.evalEmitterProp(em, idx, 'positionZ', t) || 0;
      const baseVel = this.evalEmitterProp(em, idx, 'velocity', t) || [0, -200, 0];
      const spread = this.evalEmitterProp(em, idx, 'spread', t) ?? 120;
      const motionFactor = this.evalEmitterProp(em, idx, 'motionFactor', t) ?? 1;
      const sizeScale = this.evalEmitterProp(em, idx, 'sizeScale', t) ?? 1;
      const srcName = this.evalEmitterProp(em, idx, 'sourceLayer', t) || '';
      // 发射器世界位置（用于跟随运动）
      const worldPos = m4point(worldM4, [emPos[0], emPos[1], emPosZ]);
      const prev = this.prevEmitterPos.get(em.id);
      const emVel = prev ? [(worldPos[0] - prev[0]) / dt, (worldPos[1] - prev[1]) / dt, (worldPos[2] - prev[2]) / dt] : [0, 0, 0];
      this.prevEmitterPos.set(em.id, worldPos);
      // 源几何采样器
      const sampler = emType === 'point' ? null : this.makeSampler(emType, srcName, t);
      for (let i = 0; i < n; i++) {
        if (this.particles.length >= this.maxParticles) break;
        let px, py, pz, nx = 0, ny = -1, nz = 0;
        if (sampler) {
          const s = sampler(this.rng);
          if (!s) continue;
          px = s.x; py = s.y; pz = s.z; nx = s.nx; ny = s.ny; nz = s.nz;
        } else {
          const local = [emPos[0] + (this.rng() - 0.5) * 4, emPos[1] + (this.rng() - 0.5) * 4, emPosZ];
          const w = m4point(worldM4, local);
          px = w[0]; py = w[1]; pz = w[2];
        }
        // 初速度：基速度（层空间→世界方向）+ 法线方向 + 扩散随机 + 发射器运动
        const bv = m4dir(worldM4, baseVel);
        const rv = [(this.rng() - 0.5) * 2, (this.rng() - 0.5) * 2, (this.rng() - 0.5) * 2];
        const rl = Math.hypot(...rv) || 1;
        const speedJitter = 0.6 + this.rng() * 0.8;
        const vx = bv[0] + nx * spread * 0.5 + rv[0] / rl * spread * speedJitter + emVel[0] * motionFactor;
        const vy = bv[1] + ny * spread * 0.5 + rv[1] / rl * spread * speedJitter + emVel[1] * motionFactor;
        const vz = bv[2] + nz * spread * 0.5 + rv[2] / rl * spread * speedJitter + emVel[2] * motionFactor;
        const life = lerp(lifeRange[0], lifeRange[1], this.rng());
        this.particles.push({
          id: this.nextId++, x: px, y: py, z: pz, vx, vy, vz,
          age: 0, life, size: sizeRange[0] * sizeScale,
          r: colorStart[0], g: colorStart[1], b: colorStart[2], a: opacityRange[0],
          sizeScale, collided: false,
          colorStart, colorEnd, sizeRange, opacityRange,
        });
      }
    });

    // ---- 碰撞准备 ----
    const targets = [];
    if (collCfg.enabled) {
      for (const targetId of collCfg.targets || []) {
        const tl = comp.layers.find(l => l.id === targetId);
        if (!tl) continue;
        const data = getCollisionTriangles(ctx, comp, tl, t);
        if (data && data.triangles.length >= 9) {
          const prev = this.prevCollision.get(targetId);
          targets.push({ id: targetId, data, prev });
          this.prevCollision.set(targetId, data);
        }
      }
    }

    // ---- 更新 ----
    const alive = [];
    this.pending = [];
    for (const p of this.particles) {
      p.age += dt;
      if (p.age >= p.life) continue;
      // 力
      let ax = gravity[0], ay = gravity[1], az = gravity[2] || 0;
      for (const f of compFields) {
        const fv = evalFieldVectorRaw(ctx, comp, f, t, [p.x, p.y, p.z]);
        ax += fv[0] * 60; ay += fv[1] * 60; az += fv[2] * 60;
      }
      p.vx += ax * dt; p.vy += ay * dt; p.vz += az * dt;
      const d = Math.max(0, 1 - drag * dt);
      p.vx *= d; p.vy *= d; p.vz *= d;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      // 碰撞
      if (targets.length) this.collide(p, targets, t, collCfg);
      // 生命期曲线
      const lf = clamp(p.age / p.life, 0, 1);
      p.size = lerp(p.sizeRange[0], p.sizeRange[1], lf) * p.sizeScale;
      const col = mixColor(p.colorStart, p.colorEnd, lf);
      p.r = col[0]; p.g = col[1]; p.b = col[2];
      p.a = lerp(p.opacityRange[0], p.opacityRange[1], lf);
      alive.push(p);
    }
    this.particles = alive.concat(this.pending);
  }

  makeSampler(type, srcName, t) {
    const ctx = this.store.evalCtx, comp = this.comp;
    const src = comp.layers.find(l => l.name === srcName);
    if (type === 'surface' && src) {
      if (src.type === 'node') {
        const geo = getNodeGeometry(ctx, comp, src, t);
        if (geo.points && geo.points.length) {
          const pts = geo.points;
          const m4 = evalWorldM4(ctx, comp, src, t);
          return (rng) => {
            const p = pts[Math.floor(rng() * pts.length)];
            const w = m4point(m4, [p.x, p.y, p.z || 0]);
            return { x: w[0], y: w[1], z: w[2], nx: 0, ny: 0, nz: -1 };
          };
        }
        if (geo.mesh) {
          const mesh = getNodeWorldMesh(ctx, comp, src, t);
          if (mesh) return this.meshSampler(mesh);
        }
      } else if (src.type === 'solid3d') {
        const mesh = getSolidWorldMesh(ctx, comp, src, t);
        if (mesh) return this.meshSampler(mesh);
      } else if (src.type === 'shape') {
        const geo = getShapeGeometry(ctx, comp, src, t);
        const contours = [];
        for (const f of geo.fills) for (const c of f.contours) if (c.length >= 3) contours.push(c);
        if (contours.length) {
          const m2 = evalWorldM4(ctx, comp, src, t);
          return (rng) => {
            const c = contours[Math.floor(rng() * contours.length)];
            const p = c[Math.floor(rng() * c.length)];
            const w = m4point(m2, [p.x, p.y, 0]);
            return { x: w[0], y: w[1], z: w[2], nx: 0, ny: 0, nz: -1 };
          };
        }
      }
    }
    if (type === 'curve' && src && src.type === 'shape') {
      const groups = src.content?.groups || [];
      for (let gi = 0; gi < groups.length; gi++) {
        const items = groups[gi].items || [];
        for (let ii = 0; ii < items.length; ii++) {
          if (items[ii].kind === 'path') {
            const path = evalProp(ctx, comp, src, `content.groups.${gi}.items.${ii}.path`, t);
            if (path) {
              const flat = flattenPath(path);
              const m4 = evalWorldM4(ctx, comp, src, t);
              return (rng) => {
                const c = flat[Math.floor(rng() * flat.length)];
                if (!c || c.points.length < 2) return null;
                const L = polylineLength(c.points, c.closed);
                const p = pointAtLength(c.points, c.closed, rng() * L);
                const w = m4point(m4, [p.x, p.y, 0]);
                return { x: w[0], y: w[1], z: w[2], nx: 0, ny: -1, nz: 0 };
              };
            }
          }
        }
      }
    }
    return null;
  }

  meshSampler(mesh) {
    const pos = mesh.positions, idx = mesh.indices;
    const triCount = idx.length / 3;
    if (triCount === 0) return null;
    // 按面积加权
    const areas = new Float32Array(triCount);
    let total = 0;
    for (let i = 0; i < triCount; i++) {
      const a = idx[i * 3] * 3, b = idx[i * 3 + 1] * 3, c = idx[i * 3 + 2] * 3;
      const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
      const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
      const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
      const ar = Math.hypot(cx, cy, cz) / 2;
      areas[i] = ar; total += ar;
    }
    if (total <= 0) return null;
    return (rng) => {
      let r = rng() * total, ti = 0;
      while (ti < triCount - 1 && r > areas[ti]) { r -= areas[ti]; ti++; }
      const a = idx[ti * 3] * 3, b = idx[ti * 3 + 1] * 3, c = idx[ti * 3 + 2] * 3;
      let u = rng(), v = rng();
      if (u + v > 1) { u = 1 - u; v = 1 - v; }
      const x = pos[a] + (pos[b] - pos[a]) * u + (pos[c] - pos[a]) * v;
      const y = pos[a + 1] + (pos[b + 1] - pos[a + 1]) * u + (pos[c + 1] - pos[a + 1]) * v;
      const z = pos[a + 2] + (pos[b + 2] - pos[a + 2]) * u + (pos[c + 2] - pos[a + 2]) * v;
      const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
      const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const nl = Math.hypot(nx, ny, nz) || 1;
      return { x, y, z, nx: nx / nl, ny: ny / nl, nz: nz / nl };
    };
  }

  collide(p, targets, t, collCfg) {
    const radius = Math.max(1, p.size * 0.6);
    const restitution = collCfg.restitution ?? 0.35;
    const friction = collCfg.friction ?? 0.35;
    for (const target of targets) {
      const { triangles, bounds } = target.data;
      if (p.x < bounds.minX - radius || p.x > bounds.maxX + radius ||
          p.y < bounds.minY - radius || p.y > bounds.maxY + radius ||
          p.z < bounds.minZ - radius || p.z > bounds.maxZ + radius) continue;
      const triCount = triangles.length / 9;
      // 采样上限，保证性能
      const stride = Math.max(1, Math.floor(triCount / 500));
      for (let ti = 0; ti < triCount; ti += stride) {
        const o = ti * 9;
        const ax = triangles[o], ay = triangles[o + 1], az = triangles[o + 2];
        const bx = triangles[o + 3], by = triangles[o + 4], bz = triangles[o + 5];
        const cx = triangles[o + 6], cy = triangles[o + 7], cz = triangles[o + 8];
        const hit = closestPointOnTriangle(p.x, p.y, p.z, ax, ay, az, bx, by, bz, cx, cy, cz);
        const dx = p.x - hit.x, dy = p.y - hit.y, dz = p.z - hit.z;
        const dist = Math.hypot(dx, dy, dz);
        if (dist > radius || dist < 1e-9) continue;
        // 法线
        let nx = hit.nx, ny = hit.ny, nz = hit.nz;
        // 确保法线朝向粒子
        if (nx * dx + ny * dy + nz * dz < 0) { nx = -nx; ny = -ny; nz = -nz; }
        // 推出表面
        p.x = hit.x + nx * radius; p.y = hit.y + ny * radius; p.z = hit.z + nz * radius;
        // 表面速度（有限差分，按三角形顶点索引匹配）
        let svx = 0, svy = 0, svz = 0;
        if (target.prev) {
          const pt = target.prev.triangles;
          if (pt.length === triangles.length) {
            const po = ti * 9;
            svx = ((ax - pt[po]) + (bx - pt[po + 3]) + (cx - pt[po + 6])) / 3 / this.dt;
            svy = ((ay - pt[po + 1]) + (by - pt[po + 4]) + (cy - pt[po + 7])) / 3 / this.dt;
            svz = ((az - pt[po + 2]) + (bz - pt[po + 5]) + (cz - pt[po + 8])) / 3 / this.dt;
          }
        }
        // 相对速度反弹 + 摩擦
        let rvx = p.vx - svx, rvy = p.vy - svy, rvz = p.vz - svz;
        const vn = rvx * nx + rvy * ny + rvz * nz;
        if (vn < 0) {
          rvx -= (1 + restitution) * vn * nx;
          rvy -= (1 + restitution) * vn * ny;
          rvz -= (1 + restitution) * vn * nz;
          // 切向摩擦
          const tvx = rvx - (rvx * nx + rvy * ny + rvz * nz) * nx;
          const tvy = rvy - (rvx * nx + rvy * ny + rvz * nz) * ny;
          const tvz = rvz - (rvx * nx + rvy * ny + rvz * nz) * nz;
          rvx -= tvx * friction; rvy -= tvy * friction; rvz -= tvz * friction;
          p.vx = rvx + svx; p.vy = rvy + svy; p.vz = rvz + svz;
          // 首次碰撞事件
          if (!p.collided) {
            p.collided = true;
            if (collCfg.colorShift) { p.r = Math.min(1, p.r * 1.3 + 0.2); p.g = Math.min(1, p.g * 1.2 + 0.15); }
            const secondary = collCfg.secondary ?? 0;
            const chance = collCfg.secondaryChance ?? 0;
            if (secondary > 0 && this.rng() < chance && this.particles.length + this.pending.length < this.maxParticles) {
              for (let s = 0; s < secondary; s++) {
                const sp = 80 + this.rng() * 220;
                this.pending.push({
                  id: this.nextId++,
                  x: p.x, y: p.y, z: p.z,
                  vx: nx * sp + (this.rng() - 0.5) * 160,
                  vy: ny * sp + (this.rng() - 0.5) * 160 - 60,
                  vz: nz * sp + (this.rng() - 0.5) * 160,
                  age: 0, life: p.life * (0.4 + this.rng() * 0.4),
                  size: p.size * 0.7, sizeScale: p.sizeScale,
                  r: p.r, g: p.g, b: p.b, a: p.a,
                  collided: true,
                  colorStart: p.colorStart, colorEnd: p.colorEnd,
                  sizeRange: p.sizeRange, opacityRange: p.opacityRange,
                });
              }
            }
          }
        }
        break;
      }
    }
  }

  // 查询某时刻状态（不推进模拟）
  query(time) {
    this.ensure(time);
    const step = Math.floor(time / this.dt + 1e-6);
    const snap = this.snapshots.get(step) || this.snapshots.get(step - 1);
    const particles = [];
    if (snap) {
      for (let i = 0; i < snap.length; i += SNAP_FLOATS) {
        particles.push({
          id: snap[i], x: snap[i + 1], y: snap[i + 2], z: snap[i + 3],
          vx: snap[i + 4], vy: snap[i + 5], vz: snap[i + 6],
          age: snap[i + 7], life: snap[i + 8], size: snap[i + 9],
          r: snap[i + 10], g: snap[i + 11], b: snap[i + 12], a: snap[i + 13],
        });
      }
    }
    // 拖尾：从历史快照重建
    const trailsCfg = this.layer.particles.trails || {};
    const trails = new Map();
    if (trailsCfg.enabled && particles.length) {
      const K = clamp(Math.round(trailsCfg.length ?? 10), 2, 24);
      for (const p of particles) {
        const pts = [[p.x, p.y, p.z]];
        for (let k = 1; k < K; k++) {
          const s = this.snapshots.get(step - k);
          if (!s) break;
          let found = null;
          for (let i = 0; i < s.length; i += SNAP_FLOATS) {
            if (s[i] === p.id) { found = [s[i + 1], s[i + 2], s[i + 3]]; break; }
          }
          if (!found) break;
          pts.push(found);
        }
        if (pts.length > 1) trails.set(p.id, pts);
      }
    }
    return { particles, trails };
  }
}

// 三角形最近点（Ericson）
function closestPointOnTriangle(px, py, pz, ax, ay, az, bx, by, bz, cx, cy, cz) {
  const abx = bx - ax, aby = by - ay, abz = bz - az;
  const acx = cx - ax, acy = cy - ay, acz = cz - az;
  const apx = px - ax, apy = py - ay, apz = pz - az;
  const d1 = abx * apx + aby * apy + abz * apz;
  const d2 = acx * apx + acy * apy + acz * apz;
  let nx = aby * acz - abz * acy, ny = abz * acx - abx * acz, nz = abx * acy - aby * acx;
  const nl = Math.hypot(nx, ny, nz) || 1;
  nx /= nl; ny /= nl; nz /= nl;
  if (d1 <= 0 && d2 <= 0) return { x: ax, y: ay, z: az, nx, ny, nz };
  const bpx = px - bx, bpy = py - by, bpz = pz - bz;
  const d3 = abx * bpx + aby * bpy + abz * bpz;
  const d4 = acx * bpx + acy * bpy + acz * bpz;
  if (d3 >= 0 && d4 <= d3) return { x: bx, y: by, z: bz, nx, ny, nz };
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) {
    const v = d1 / (d1 - d3);
    return { x: ax + abx * v, y: ay + aby * v, z: az + abz * v, nx, ny, nz };
  }
  const cpx = px - cx, cpy = py - cy, cpz = pz - cz;
  const d5 = abx * cpx + aby * cpy + abz * cpz;
  const d6 = acx * cpx + acy * cpy + acz * cpz;
  if (d6 >= 0 && d5 <= d6) return { x: cx, y: cy, z: cz, nx, ny, nz };
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) {
    const w = d2 / (d2 - d6);
    return { x: ax + acx * w, y: ay + acy * w, z: az + acz * w, nx, ny, nz };
  }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && (d4 - d3) >= 0 && (d5 - d6) >= 0) {
    const w = (d4 - d3) / ((d4 - d3) + (d5 - d6));
    return { x: bx + (cx - bx) * w, y: by + (cy - by) * w, z: bz + (cz - bz) * w, nx, ny, nz };
  }
  const denom = 1 / (va + vb + vc);
  const v = vb * denom, w = vc * denom;
  return {
    x: ax + abx * v + acx * w,
    y: ay + aby * v + acy * w,
    z: az + abz * v + acz * w,
    nx, ny, nz,
  };
}

// 模拟实例管理：每 (comp,layer) 一个模拟实例
const sims = new Map();
export function getParticleSim(store, comp, layer) {
  const key = comp.id + '|' + layer.id;
  let sim = sims.get(key);
  if (!sim || sim.store !== store) {
    sim = new ParticleSim(store, comp, layer);
    sims.set(key, sim);
  }
  return sim;
}
export function invalidateParticleSims() {
  for (const sim of sims.values()) sim.invalidate();
}
