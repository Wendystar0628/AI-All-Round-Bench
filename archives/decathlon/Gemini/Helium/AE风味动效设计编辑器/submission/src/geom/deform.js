// 3D Geometry Deformation:
// - Position/Rotation/Scale Pins with smooth normalized IDW-LBS weights (NO tearing!)
// - 3D Bend & Twist modifiers
// - Forging Impact Dent + Elastic Shockwave Ripple
// - Spatial Field Vertex Displacement (reusing exact same fields from fields.js!)
// - Recomputes vertex normals & bounds; provides area-weighted surface sampling!

import { computeMeshBoundsAndNormals } from './extrude.js';
import { evaluateFieldStack } from './fields.js';
import { DEG2RAD, m4, v3 } from '../core/math.js';

export function cloneMesh(mesh) {
  return {
    positions: new Float32Array(mesh.positions),
    normals: new Float32Array(mesh.normals),
    uvs: new Float32Array(mesh.uvs),
    indices: new Uint32Array(mesh.indices),
    bounds: mesh.bounds
      ? {
          min: mesh.bounds.min.slice(),
          max: mesh.bounds.max.slice(),
          center: mesh.bounds.center.slice(),
          size: mesh.bounds.size.slice(),
        }
      : { min: [0, 0, 0], max: [0, 0, 0], center: [0, 0, 0], size: [0, 0, 0] },
    vertexCount: mesh.vertexCount,
    triangleCount: mesh.triangleCount,
  };
}

export function applyMeshDeformations(baseMesh, opts = {}) {
  if (!baseMesh || baseMesh.positions.length === 0) return baseMesh;
  const bendDeg = opts.bend ?? 0;
  const bendAxis = opts.bendAxis || 'y';
  const twistDeg = opts.twist ?? 0;
  const twistAxis = opts.twistAxis || 'y';
  const pins = Array.isArray(opts.pins) ? opts.pins : [];
  const dent = opts.dent;
  const fields = Array.isArray(opts.fields) ? opts.fields : [];
  const fieldStrength = opts.fieldStrength ?? 1;
  const worldMat = opts.worldMat || null;
  const invWorldMat = opts.invWorldMat || (worldMat ? m4.invert(worldMat) : null);
  const time = opts.time ?? 0;

  const hasBend = Math.abs(bendDeg) > 0.05;
  const hasTwist = Math.abs(twistDeg) > 0.05;
  const hasPins = pins.length > 0 && pins.some((p) => p.enabled !== false && p.active);
  const hasDent = dent && dent.enabled && (Math.abs(dent.depth || 0) > 0.05 || Math.abs(dent.ripple || 0) > 0.05);
  const hasFields = fields.length > 0 && Math.abs(fieldStrength) > 1e-4;

  if (!hasBend && !hasTwist && !hasPins && !hasDent && !hasFields) {
    return baseMesh;
  }

  const out = cloneMesh(baseMesh);
  const pos = out.positions;
  const b = baseMesh.bounds;
  const c = b.center;
  const size = b.size;
  const halfH = Math.max(1, (bendAxis === 'x' ? size[0] : bendAxis === 'z' ? size[2] : size[1]) * 0.5);
  const halfHT = Math.max(1, (twistAxis === 'x' ? size[0] : twistAxis === 'z' ? size[2] : size[1]) * 0.5);

  const vCount = pos.length / 3;

  // Precompute pin transforms (relative to rest positions so multiple pins blend smoothly without tearing!)
  const activePins = hasPins
    ? pins.filter((p) => p.enabled !== false).map((p) => {
        const rest = p.restPos || [0, 0, 0];
        const target = p.curPos || rest;
        const dx = target[0] - rest[0];
        const dy = target[1] - rest[1];
        const dz = target[2] - rest[2];
        const rot = (p.curRot ?? 0) * DEG2RAD;
        const sc = (p.curScale ?? 100) / 100;
        const rad = Math.max(20, p.radius ?? 220);
        return { rest, dx, dy, dz, cosR: Math.cos(rot), sinR: Math.sin(rot), sc, rad };
      })
    : [];

  for (let i = 0; i < vCount; i++) {
    const idx = i * 3;
    let x = pos[idx], y = pos[idx + 1], z = pos[idx + 2];

    // 1. 3D Twist
    if (hasTwist) {
      let axisVal = y - c[1];
      let norm = axisVal / halfHT;
      const angle = norm * twistDeg * DEG2RAD;
      const ca = Math.cos(angle), sa = Math.sin(angle);
      if (twistAxis === 'y') {
        const rx = x - c[0], rz = z - c[2];
        x = c[0] + rx * ca - rz * sa;
        z = c[2] + rx * sa + rz * ca;
      } else if (twistAxis === 'x') {
        const n2 = (x - c[0]) / halfHT;
        const a2 = n2 * twistDeg * DEG2RAD;
        const c2 = Math.cos(a2), s2 = Math.sin(a2);
        const ry = y - c[1], rz = z - c[2];
        y = c[1] + ry * c2 - rz * s2;
        z = c[2] + ry * s2 + rz * c2;
      } else {
        const n2 = (z - c[2]) / halfHT;
        const a2 = n2 * twistDeg * DEG2RAD;
        const c2 = Math.cos(a2), s2 = Math.sin(a2);
        const rx = x - c[0], ry = y - c[1];
        x = c[0] + rx * c2 - ry * s2;
        y = c[1] + rx * s2 + ry * c2;
      }
    }

    // 2. 3D Bend (cylindrical arc bending around axis)
    if (hasBend) {
      const k = (bendDeg * DEG2RAD) / (2 * halfH);
      if (Math.abs(k) > 1e-5) {
        const r = 1 / k;
        if (bendAxis === 'y') {
          const theta = (y - c[1]) * k;
          const dr = r - (z - c[2]);
          y = c[1] + Math.sin(theta) * dr;
          z = c[2] + r - Math.cos(theta) * dr;
        } else if (bendAxis === 'x') {
          const theta = (x - c[0]) * k;
          const dr = r - (z - c[2]);
          x = c[0] + Math.sin(theta) * dr;
          z = c[2] + r - Math.cos(theta) * dr;
        } else {
          const theta = (z - c[2]) * k;
          const dr = r - (y - c[1]);
          z = c[2] + Math.sin(theta) * dr;
          y = c[1] + r - Math.cos(theta) * dr;
        }
      }
    }

    // 3. Smooth Multi-Pin Linear Blend Skinning (partition of unity weights => zero tearing!)
    if (activePins.length > 0) {
      let wSum = 0;
      let ox = 0, oy = 0, oz = 0;
      for (const pin of activePins) {
        const rx = x - pin.rest[0];
        const ry = y - pin.rest[1];
        const rz = z - pin.rest[2];
        const d2 = rx * rx + ry * ry + rz * rz;
        // Smooth compact Gaussian-like kernel guaranteeing non-zero positive weights smoothly blending
        const w = 1 / (Math.pow(d2 / (pin.rad * pin.rad), 1.5) + 0.08);
        // Apply pin's local scale + Z-rotation around pin rest pos + translation
        const sx = rx * pin.sc;
        const sy = ry * pin.sc;
        const tx = pin.rest[0] + (sx * pin.cosR - sy * pin.sinR) + pin.dx;
        const ty = pin.rest[1] + (sx * pin.sinR + sy * pin.cosR) + pin.dy;
        const tz = pin.rest[2] + rz * pin.sc + pin.dz;
        ox += tx * w;
        oy += ty * w;
        oz += tz * w;
        wSum += w;
      }
      if (wSum > 1e-6) {
        x = ox / wSum;
        y = oy / wSum;
        z = oz / wSum;
      }
    }

    // 4. Forging Hammer Impact Dent + radial displacement bulge + shockwave ripple!
    if (hasDent) {
      const dc = dent.center || [0, 0, 0];
      const rad = Math.max(15, dent.radius ?? 180);
      const depthAmt = dent.depth ?? 0;
      const rippleAmt = dent.ripple ?? 0;
      const dx = x - dc[0], dy = y - dc[1], dz = z - dc[2];
      const dist = Math.hypot(dx, dy, dz);
      if (dist < rad * 1.9) {
        const nd = dist / rad;
        // Smooth crater indentation + surrounding slight displaced metal rim!
        const crater = Math.exp(-nd * nd * 2.2);
        const rim = Math.exp(-Math.pow(nd - 0.85, 2) * 5.0) * 0.32;
        const wave = rippleAmt * Math.sin(nd * 10.5 - time * 18.0) * Math.exp(-nd * 1.5);
        // Push inward along Z (or radial toward anvil) & bulge outward radially on rim
        // Softened denominator avoids radial pinhole tearing for vertices near the exact impact center
        const rLen = Math.hypot(dx, dy, rad * 0.18);
        const radialBulge = (crater * depthAmt * 0.42 + rim * depthAmt * 0.55) / rLen;
        x += dx * radialBulge;
        y += dy * radialBulge;
        // Squash Z thickness slightly at impact point & add wave displacement
        const zSign = z >= 0 ? 1 : -1;
        z -= zSign * crater * depthAmt * 0.65;
        z += wave * (zSign >= 0 ? 1 : -0.6);
      }
    }

    // 5. Spatial Fields (EXACT same fields that drive particle motion!)
    if (hasFields) {
      const wp = worldMat ? m4.transformPoint(worldMat, [x, y, z]) : [x, y, z];
      const { force } = evaluateFieldStack(fields, wp, time);
      const dispX = force[0] * fieldStrength;
      const dispY = force[1] * fieldStrength;
      const dispZ = force[2] * fieldStrength;
      if (invWorldMat) {
        const localDisp = m4.transformVec(invWorldMat, [dispX, dispY, dispZ]);
        x += localDisp[0];
        y += localDisp[1];
        z += localDisp[2];
      } else {
        x += dispX; y += dispY; z += dispZ;
      }
    }

    pos[idx] = x;
    pos[idx + 1] = y;
    pos[idx + 2] = z;
  }

  return computeMeshBoundsAndNormals(out, true);
}

// Compute area-weighted CDF for fast uniform sampling on deformed 3D mesh surface
export function buildMeshSurfaceSampler(mesh) {
  if (!mesh || mesh.indices.length < 3) return null;
  const pos = mesh.positions;
  const idx = mesh.indices;
  const triCount = idx.length / 3;
  const cdf = new Float64Array(triCount);
  let totalArea = 0;

  for (let i = 0; i < triCount; i++) {
    const a = idx[i * 3] * 3, b = idx[i * 3 + 1] * 3, c = idx[i * 3 + 2] * 3;
    const e1x = pos[b] - pos[a], e1y = pos[b + 1] - pos[a + 1], e1z = pos[b + 2] - pos[a + 2];
    const e2x = pos[c] - pos[a], e2y = pos[c + 1] - pos[a + 1], e2z = pos[c + 2] - pos[a + 2];
    const cx = e1y * e2z - e1z * e2y;
    const cy = e1z * e2x - e1x * e2z;
    const cz = e1x * e2y - e1y * e2x;
    totalArea += 0.5 * Math.hypot(cx, cy, cz);
    cdf[i] = totalArea;
  }
  if (totalArea < 1e-6) return null;

  return function sample(u0, u1, u2, biasCenter = null, biasRadius = 0) {
    // Pick triangle weighted by area (or retry slightly if localized emission requested)
    let lo = 0, hi = triCount - 1;
    const target = u0 * totalArea;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (cdf[mid] < target) lo = mid + 1;
      else hi = mid;
    }
    const i = lo;
    const ia = idx[i * 3] * 3, ib = idx[i * 3 + 1] * 3, ic = idx[i * 3 + 2] * 3;
    const su = Math.sqrt(u1);
    const b0 = 1 - su;
    const b1 = su * (1 - u2);
    const b2 = su * u2;
    const p = [
      pos[ia] * b0 + pos[ib] * b1 + pos[ic] * b2,
      pos[ia + 1] * b0 + pos[ib + 1] * b1 + pos[ic + 1] * b2,
      pos[ia + 2] * b0 + pos[ib + 2] * b1 + pos[ic + 2] * b2,
    ];
    const e1 = [pos[ib] - pos[ia], pos[ib + 1] - pos[ia + 1], pos[ib + 2] - pos[ia + 2]];
    const e2 = [pos[ic] - pos[ia], pos[ic + 1] - pos[ia + 1], pos[ic + 2] - pos[ia + 2]];
    const n = v3.norm(v3.cross(e1, e2));
    return { position: p, normal: n };
  };
}
