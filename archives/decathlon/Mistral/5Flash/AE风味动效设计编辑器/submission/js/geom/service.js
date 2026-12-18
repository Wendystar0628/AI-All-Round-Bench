// 几何服务：统一求值与缓存（源轮廓→变形→挤出网格→世界空间→碰撞数据）
import { evalProp, evalWorldM4, evalWorldM2 } from '../core/eval.js';
import { flattenPath, pathBounds } from './path.js';
import { extrudeContours, MeshBuilder } from './extrude.js';
import { triangulate } from './boolean.js';
import { evalShapeLayer } from './shape.js';
import { deformPoints, evalFieldProp } from '../sim/fields.js';
import { evalNodeGraph } from '../nodes/graph.js';
import { layoutText, textToContours } from '../text/text.js';
import { m4point, m4dir, m4invert, vnorm, vcross, vsub } from '../core/util.js';

const cache = new Map();
function cached(key, fn) {
  if (cache.has(key)) return cache.get(key);
  const v = fn();
  if (cache.size > 600) cache.clear();
  cache.set(key, v);
  return v;
}
export function clearGeometryCache() { cache.clear(); }

function ck(ctx, comp, layer, time, kind) {
  return ctx.store.version + '|' + comp.id + '|' + layer.id + '|' + time.toFixed(3) + '|' + kind;
}

// ---- 源轮廓（图层空间，flattened [{points, closed}]）----
export function getSolidSourceContours(ctx, comp, layer, time) {
  return cached(ck(ctx, comp, layer, time, 'src'), () => {
    const solid = layer.solid;
    const sourceType = evalProp(ctx, comp, layer, 'solid.sourceType', time) || 'text';
    const sourceName = evalProp(ctx, comp, layer, 'solid.sourceLayer', time) || '';
    let path = null;
    if (sourceType === 'self') {
      path = evalProp(ctx, comp, layer, 'solid.selfPath', time);
    } else {
      const src = comp.layers.find(l => l.name === sourceName);
      if (src) {
        if (sourceType === 'text' && src.type === 'text') {
          const vals = {
            content: evalProp(ctx, comp, src, 'text.content', time),
            fontFamily: evalProp(ctx, comp, src, 'text.fontFamily', time),
            fontSize: evalProp(ctx, comp, src, 'text.fontSize', time),
            fontWeight: evalProp(ctx, comp, src, 'text.fontWeight', time),
            lineHeight: evalProp(ctx, comp, src, 'text.lineHeight', time),
            letterSpacing: evalProp(ctx, comp, src, 'text.letterSpacing', time),
            align: evalProp(ctx, comp, src, 'text.align', time),
          };
          const layout = layoutText(vals);
          path = textToContours(vals, layout);
        } else if (sourceType === 'shape' && src.type === 'shape') {
          const groups = src.content?.groups || [];
          outer: for (let gi = 0; gi < groups.length; gi++) {
            const items = groups[gi].items || [];
            for (let ii = 0; ii < items.length; ii++) {
              if (items[ii].kind === 'path') {
                path = evalProp(ctx, comp, src, `content.groups.${gi}.items.${ii}.path`, time);
                break outer;
              }
            }
          }
        }
      }
    }
    if (!path || !path.contours) return [];
    return flattenPath(path, 24).filter(c => c.points.length >= 3).map(c => ({ points: c.points, closed: true }));
  });
}

// ---- 变形后的轮廓（含每点 z 偏移）----
export function getDeformedContours(ctx, comp, layer, time) {
  return cached(ck(ctx, comp, layer, time, 'deform'), () => {
    const src = getSolidSourceContours(ctx, comp, layer, time);
    const fields = resolveFields(ctx, comp, layer, time);
    const hasPins = (layer.pins || []).length > 0;
    if (!hasPins && fields.length === 0) {
      return src.map(c => ({ points: c.points.map(p => ({ x: p.x, y: p.y, z: 0 })), closed: c.closed }));
    }
    return src.map(c => ({
      points: deformPoints(ctx, comp, layer, time, c.points, fields),
      closed: c.closed,
    }));
  });
}

export function resolveFields(ctx, comp, layer, time) {
  const ids = layer.fields || [];
  const compFields = comp.fields || [];
  return ids.map(id => compFields.find(f => f.id === id)).filter(Boolean);
}

// Z 查询（形变后的每点 z 偏移）
class ZLookup {
  constructor(contours) {
    this.cell = 60;
    this.grid = new Map();
    for (const c of contours) for (const p of c.points) {
      const gx = Math.floor(p.x / this.cell), gy = Math.floor(p.y / this.cell);
      const k = gx + ',' + gy;
      if (!this.grid.has(k)) this.grid.set(k, []);
      this.grid.get(k).push(p);
    }
  }
  at(x, y) {
    const gx = Math.floor(x / this.cell), gy = Math.floor(y / this.cell);
    let best = null, bestD = Infinity;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const arr = this.grid.get((gx + i) + ',' + (gy + j));
      if (!arr) continue;
      for (const p of arr) {
        const d = (p.x - x) ** 2 + (p.y - y) ** 2;
        if (d < bestD) { bestD = d; best = p; }
      }
    }
    return best ? (best.z || 0) : 0;
  }
}

// ---- 挤出网格（图层空间）----
export function getSolidMesh(ctx, comp, layer, time) {
  return cached(ck(ctx, comp, layer, time, 'mesh'), () => {
    const contours = getDeformedContours(ctx, comp, layer, time);
    if (!contours.length) return null;
    const depth = Math.max(0.01, evalProp(ctx, comp, layer, 'solid.depth', time) ?? 60);
    const bevelSize = Math.max(0, evalProp(ctx, comp, layer, 'solid.bevelSize', time) ?? 0);
    const bevelThickness = Math.max(0, evalProp(ctx, comp, layer, 'solid.bevelThickness', time) ?? 0);
    const zLookup = new ZLookup(contours);
    let mesh = extrudeContours(contours, {
      depth, bevelSize, bevelThickness,
      zFn: (x, y) => zLookup.at(x, y),
    });
    // 弯曲 / 扭转（可动画）
    const bend = evalProp(ctx, comp, layer, 'solid.bend', time) || 0;
    const twist = evalProp(ctx, comp, layer, 'solid.twist', time) || 0;
    if (Math.abs(bend) > 0.01 || Math.abs(twist) > 0.01) {
      const pos = mesh.positions, nrm = mesh.normals;
      let cx = 0, cy = 0; const n = pos.length / 3;
      for (let i = 0; i < pos.length; i += 3) { cx += pos[i]; cy += pos[i + 1]; }
      cx /= n; cy /= n;
      const bendRad = bend * Math.PI / 180;
      const twistRad = twist * Math.PI / 180;
      const R = Math.abs(bendRad) > 1e-6 ? depth / bendRad : 0;
      for (let i = 0; i < pos.length; i += 3) {
        const z = pos[i + 2];
        const f = depth > 1e-6 ? z / depth : 0;
        if (Math.abs(twistRad) > 1e-6) {
          const a = twistRad * f;
          const dx = pos[i] - cx, dy = pos[i + 1] - cy;
          const c = Math.cos(a), s2 = Math.sin(a);
          pos[i] = cx + dx * c - dy * s2;
          pos[i + 1] = cy + dx * s2 + dy * c;
        }
        if (Math.abs(bendRad) > 1e-6) {
          const theta = bendRad * f;
          pos[i] += R * (1 - Math.cos(theta));
        }
      }
      // 重算法线
      nrm.fill(0);
      const idx = mesh.indices;
      for (let t = 0; t < idx.length; t += 3) {
        const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
        const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
        const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        for (const vi of [a, b, c]) { nrm[vi] += nx; nrm[vi + 1] += ny; nrm[vi + 2] += nz; }
      }
      for (let i = 0; i < nrm.length; i += 3) {
        const l = Math.hypot(nrm[i], nrm[i + 1], nrm[i + 2]) || 1;
        nrm[i] /= l; nrm[i + 1] /= l; nrm[i + 2] /= l;
      }
    }
    return mesh;
  });
}

// ---- 世界空间网格 ----
export function transformMesh(mesh, m4) {
  const pos = mesh.positions, nrm = mesh.normals;
  const outPos = new Float32Array(pos.length);
  const outNrm = new Float32Array(nrm.length);
  // 法线矩阵 = 逆转置（近似用逆矩阵的上三角）
  const inv = m4invert(m4);
  for (let i = 0; i < pos.length; i += 3) {
    const p = m4point(m4, [pos[i], pos[i + 1], pos[i + 2]]);
    outPos[i] = p[0]; outPos[i + 1] = p[1]; outPos[i + 2] = p[2];
    // 法线用逆转置：n' = inv(M)^T * n
    const n0 = nrm[i], n1 = nrm[i + 1], n2 = nrm[i + 2];
    const nx = inv[0] * n0 + inv[4] * n1 + inv[8] * n2;
    const ny = inv[1] * n0 + inv[5] * n1 + inv[9] * n2;
    const nz = inv[2] * n0 + inv[6] * n1 + inv[10] * n2;
    const l = Math.hypot(nx, ny, nz) || 1;
    outNrm[i] = nx / l; outNrm[i + 1] = ny / l; outNrm[i + 2] = nz / l;
  }
  return { positions: outPos, normals: outNrm, indices: mesh.indices };
}

export function getSolidWorldMesh(ctx, comp, layer, time) {
  return cached(ck(ctx, comp, layer, time, 'wmesh'), () => {
    const mesh = getSolidMesh(ctx, comp, layer, time);
    if (!mesh) return null;
    const m4 = evalWorldM4(ctx, comp, layer, time);
    return transformMesh(mesh, m4);
  });
}

// ---- 节点图层几何 ----
export function getNodeGeometry(ctx, comp, layer, time) {
  return cached(ck(ctx, comp, layer, time, 'node'), () => evalNodeGraph(ctx, comp, layer, time));
}

export function getNodeWorldMesh(ctx, comp, layer, time) {
  return cached(ck(ctx, comp, layer, time, 'nodewmesh'), () => {
    const geo = getNodeGeometry(ctx, comp, layer, time);
    if (!geo.mesh) return null;
    const m4 = evalWorldM4(ctx, comp, layer, time);
    return transformMesh(geo.mesh, m4);
  });
}

// ---- 形状图层几何 ----
export function getShapeGeometry(ctx, comp, layer, time) {
  return cached(ck(ctx, comp, layer, time, 'shape'), () => evalShapeLayer(ctx, comp, layer, time));
}

// ---- 碰撞数据：世界空间三角面 ----
export function getCollisionTriangles(ctx, comp, layer, time) {
  return cached(ck(ctx, comp, layer, time, 'collide'), () => {
    let mesh = null;
    if (layer.type === 'solid3d') mesh = getSolidWorldMesh(ctx, comp, layer, time);
    else if (layer.type === 'node') mesh = getNodeWorldMesh(ctx, comp, layer, time);
    else if (layer.type === 'shape') {
      // 平面三角化（z=0 平面，经世界变换）
      const geo = getShapeGeometry(ctx, comp, layer, time);
      const contours = [];
      for (const f of geo.fills) for (const c of f.contours) if (c.length >= 3) contours.push({ points: c, closed: true });
      if (!contours.length) return null;
      const tri = triangulate(contours);
      const m2 = evalWorldM2(ctx, comp, layer, time);
      const pos = new Float32Array(tri.positions.length / 2 * 3);
      for (let i = 0; i < tri.positions.length; i += 2) {
        const x = tri.positions[i], y = tri.positions[i + 1];
        pos[i / 2 * 3] = m2[0] * x + m2[2] * y + m2[4];
        pos[i / 2 * 3 + 1] = m2[1] * x + m2[3] * y + m2[5];
        pos[i / 2 * 3 + 2] = 0;
      }
      mesh = { positions: pos, normals: new Float32Array(pos.length), indices: tri.indices };
    }
    if (!mesh) return null;
    // 提取三角面 + 包围盒
    const pos = mesh.positions, idx = mesh.indices;
    const tris = new Float32Array(idx.length * 3);
    let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    for (let i = 0; i < idx.length; i++) {
      const vi = idx[i] * 3;
      tris[i * 3] = pos[vi]; tris[i * 3 + 1] = pos[vi + 1]; tris[i * 3 + 2] = pos[vi + 2];
      minX = Math.min(minX, pos[vi]); maxX = Math.max(maxX, pos[vi]);
      minY = Math.min(minY, pos[vi + 1]); maxY = Math.max(maxY, pos[vi + 1]);
      minZ = Math.min(minZ, pos[vi + 2]); maxZ = Math.max(maxZ, pos[vi + 2]);
    }
    return { triangles: tris, bounds: { minX, minY, minZ, maxX, maxY, maxZ } };
  });
}

// 网格包围盒（世界空间）
export function meshBounds(mesh) {
  let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  const p = mesh.positions;
  for (let i = 0; i < p.length; i += 3) {
    minX = Math.min(minX, p[i]); maxX = Math.max(maxX, p[i]);
    minY = Math.min(minY, p[i + 1]); maxY = Math.max(maxY, p[i + 1]);
    minZ = Math.min(minZ, p[i + 2]); maxZ = Math.max(maxZ, p[i + 2]);
  }
  return { minX, minY, minZ, maxX, maxY, maxZ };
}
