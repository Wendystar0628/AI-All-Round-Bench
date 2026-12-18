import { clamp, v3, m4 } from '../core/math.js';
import { curlNoise3D } from '../core/random.js';
import { evalProp, getLayerWorldMatrix } from '../anim/eval.js';
import { getLayerById } from '../model/schema.js';

// Unified Spatial Field evaluation: SAME fields drive BOTH mesh vertex deformation AND particle motion!

export function evalSingleField(field, worldPos, time) {
  const pos = field.worldPos || [0, 0, 0];
  const radius = Math.max(1, field.radius ?? 320);
  const falloffPow = Math.max(0.1, field.falloff ?? 1.5);
  const strength = field.strength ?? 0;

  const dx = worldPos[0] - pos[0];
  const dy = worldPos[1] - pos[1];
  const dz = worldPos[2] - pos[2];
  const dist = Math.hypot(dx, dy, dz);

  // Smooth distance attenuation factor in [0, 1]
  const rawFalloff = dist >= radius ? 0 : Math.pow(1 - dist / radius, falloffPow);
  if (rawFalloff <= 1e-5) {
    return { force: [0, 0, 0], weight: 0 };
  }

  let vec = [0, 0, 0];
  if (field.fieldType === 'distance') {
    // Radial push/pull away from center (negative strength pulls inward)
    if (dist > 1e-4) {
      vec = [(dx / dist) * strength * rawFalloff, (dy / dist) * strength * rawFalloff, (dz / dist) * strength * rawFalloff];
    } else {
      vec = [0, strength * rawFalloff, 0];
    }
  } else if (field.fieldType === 'noise') {
    const freq = Math.max(0.0005, field.frequency ?? 0.008);
    const tShift = time * 0.65;
    const cn = curlNoise3D(worldPos[0] * freq + tShift * 0.3, worldPos[1] * freq + tShift * 0.5, worldPos[2] * freq - tShift * 0.2, 77);
    vec = [cn[0] * strength * rawFalloff, cn[1] * strength * rawFalloff, cn[2] * strength * rawFalloff];
  } else if (field.fieldType === 'vortex') {
    const ax = v3.norm(field.axis || [0, 1, 0]);
    const rel = [dx, dy, dz];
    // Tangential swirl = cross(axis, rel)
    const tang = v3.cross(ax, rel);
    const tLen = v3.len(tang);
    if (tLen > 1e-4) {
      const nT = v3.scale(tang, 1 / tLen);
      // Slight upward drift inside vortex for organic swirling sparks
      vec = [
        nT[0] * strength * rawFalloff,
        nT[1] * strength * rawFalloff,
        nT[2] * strength * rawFalloff,
      ];
    }
  }

  return { force: vec, weight: rawFalloff };
}

export function gatherFields(comp, fieldIds, time, extraFieldNodes = []) {
  const fields = [];
  if (comp && Array.isArray(comp.layers)) {
    if (Array.isArray(fieldIds) && fieldIds.length === 0) {
      return extraFieldNodes.filter(Boolean);
    }
    const filter = Array.isArray(fieldIds) ? new Set(fieldIds) : null;
    for (const l of comp.layers) {
      if (l.type !== 'field' || !l.enabled) continue;
      if (time < l.inPoint - 1e-4 || time > l.outPoint + 1e-4) continue;
      if (filter && !filter.has(l.id)) continue;
      const wm = getLayerWorldMatrix(comp, l, time);
      const fd = l.fieldData;
      fields.push({
        id: l.id,
        name: l.name,
        fieldType: fd.fieldType || 'noise',
        worldPos: m4.transformPoint(wm, [0, 0, 0]),
        strength: evalProp(comp, l, 'fieldData.strength', fd.strength, time),
        radius: evalProp(comp, l, 'fieldData.radius', fd.radius, time),
        falloff: evalProp(comp, l, 'fieldData.falloff', fd.falloff, time),
        frequency: evalProp(comp, l, 'fieldData.frequency', fd.frequency, time),
        axis: v3.norm(m4.transformVec(wm, fd.axis || [0, 1, 0])),
        blendMode: fd.blendMode || 'add',
      });
    }
  }
  for (const nf of extraFieldNodes) {
    if (nf) fields.push(nf);
  }
  return fields;
}

export function evaluateFieldStack(fields, worldPos, time) {
  let fx = 0, fy = 0, fz = 0;
  let maxW = 0;
  let initialized = false;

  for (const f of fields) {
    const { force, weight } = evalSingleField(f, worldPos, time);
    if (weight <= 1e-5) continue;
    const mode = f.blendMode || 'add';
    if (mode === 'multiply' && initialized) {
      const m = 0.5 + weight;
      fx *= m; fy *= m; fz *= m;
    } else if (mode === 'max') {
      const curLen = Math.hypot(fx, fy, fz);
      const newLen = Math.hypot(force[0], force[1], force[2]);
      if (newLen > curLen) {
        fx = force[0]; fy = force[1]; fz = force[2];
      }
    } else {
      fx += force[0]; fy += force[1]; fz += force[2];
    }
    maxW = Math.max(maxW, weight);
    initialized = true;
  }

  return { force: [fx, fy, fz], weight: clamp(maxW, 0, 1) };
}
