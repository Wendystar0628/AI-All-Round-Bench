// Exact Camera Projection, CPU Raycasting on Live Deformed Meshes & 3D Planes,
// and Screen-Space Gizmo/Handle Hit Testing — matching the WebGL2 projection matrix identically!

import { m4, v3, rayTriangle, rayPlane } from '../core/math.js';
import { getActiveCameraState, getLayerWorldMatrix, isLayerActiveAtTime } from '../anim/eval.js';
import { peekLayerCanvas } from './layer2d.js';

export function projectWorldPoint(comp, time, worldPt, viewW, viewH, camOverride = null) {
  const cam = camOverride || getActiveCameraState(comp, time);
  return m4.project(cam.vp, worldPt, viewW, viewH);
}

// Cast a ray from canvas pixel (px, py) and hit the closest visible selectable geometry/layer!
export function pickLayerAtScreenPoint(comp, time, px, py, viewW, viewH, sceneData = null) {
  const cam = sceneData?.cam || getActiveCameraState(comp, time);
  const ray = m4.unprojectRay(cam.invVP, px, py, viewW, viewH);
  let best = null;

  for (const layer of comp.layers) {
    if (!isLayerActiveAtTime(layer, time) || layer.locked) continue;

    if (layer.type === 'solid3d') {
      const entry = sceneData?.meshes?.get(layer.id);
      const mesh = entry?.mesh;
      const wm = entry?.worldMat || getLayerWorldMatrix(comp, layer, time);
      if (!mesh || !mesh.indices?.length) continue;
      const invWM = m4.invert(wm);
      const lo = m4.transformPoint(invWM, ray.origin);
      const ld = v3.norm(m4.transformVec(invWM, ray.dir));

      // Quick AABB reject
      if (!rayAABB(lo, ld, mesh.bounds.min, mesh.bounds.max)) continue;

      const pos = mesh.positions;
      const idx = mesh.indices;
      let hitT = Infinity;
      for (let i = 0; i < idx.length; i += 3) {
        const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3;
        const h = rayTriangle(
          lo, ld,
          [pos[a], pos[a + 1], pos[a + 2]],
          [pos[b], pos[b + 1], pos[b + 2]],
          [pos[c], pos[c + 1], pos[c + 2]],
          true
        );
        if (h && h.t < hitT) {
          hitT = h.t;
        }
      }
      if (hitT < Infinity) {
        const hitLocal = v3.add(lo, v3.scale(ld, hitT));
        const hitWorld = m4.transformPoint(wm, hitLocal);
        const worldDist = v3.dist(ray.origin, hitWorld);
        if (!best || worldDist < best.dist) {
          best = { layer, dist: worldDist, worldPos: hitWorld, localPos: hitLocal, kind: 'solid3d' };
        }
      }
    } else if (layer.type === 'light' || layer.type === 'camera' || layer.type === 'field' || layer.type === 'null' || layer.type === 'particle') {
      const wm = getLayerWorldMatrix(comp, layer, time);
      const wp = m4.transformPoint(wm, [0, 0, 0]);
      const sp = m4.project(cam.vp, wp, viewW, viewH);
      if (sp && Math.hypot(sp.x - px, sp.y - py) < 18) {
        const d = v3.dist(ray.origin, wp);
        if (!best || d < best.dist) {
          best = { layer, dist: d, worldPos: wp, localPos: [0, 0, 0], kind: 'gizmo' };
        }
      }
    } else if (layer.type === 'shape' || layer.type === 'text' || layer.type === 'precomp') {
      const wm = getLayerWorldMatrix(comp, layer, time);
      const planeCenter = m4.transformPoint(wm, [0, 0, 0]);
      const planeNormal = v3.norm(m4.transformVec(wm, [0, 0, 1]));
      const hp = rayPlane(ray.origin, ray.dir, planeCenter, planeNormal);
      if (hp) {
        const inv = m4.invert(wm);
        const lp = m4.transformPoint(inv, hp.point);
        const isLocal3D = !!layer.is3D;
        const inBounds = layer.type === 'precomp'
          ? (Math.abs(lp[0]) <= comp.width * 0.5 && Math.abs(lp[1]) <= comp.height * 0.5)
          : isLocal3D
          ? (Math.abs(lp[0]) <= 512 && Math.abs(lp[1]) <= 512)
          : (Math.abs(hp.point[0]) <= comp.width * 0.5 && Math.abs(hp.point[1]) <= comp.height * 0.5);
        if (inBounds) {
          // Skip transparent pixels & holes on shape/text planes so clicks pass straight through to geometry behind!
          if (layer.type === 'shape' || layer.type === 'text') {
            try {
              const cached = peekLayerCanvas(`${layer.id}:${isLocal3D ? '3d' : '2d'}`);
              if (cached && cached.width > 0 && cached.height > 0) {
                const u = isLocal3D ? (lp[0] / 1024 + 0.5) : ((hp.point[0] + comp.width * 0.5) / comp.width);
                const v = isLocal3D ? (0.5 - lp[1] / 1024) : ((comp.height * 0.5 - hp.point[1]) / comp.height);
                const sx = Math.max(0, Math.min(cached.width - 1, Math.floor(u * cached.width)));
                const sy = Math.max(0, Math.min(cached.height - 1, Math.floor(v * cached.height)));
                const pxData = cached.getContext('2d').getImageData(sx, sy, 1, 1).data;
                if (pxData[3] < 12) continue;
              }
            } catch {}
          }
          const d = v3.dist(ray.origin, hp.point);
          if (!best || d < best.dist) {
            best = { layer, dist: d, worldPos: hp.point, localPos: lp, kind: 'plane' };
          }
        }
      }
    }
  }

  return best;
}

function rayAABB(origin, dir, mn, mx) {
  let tmin = -Infinity, tmax = Infinity;
  for (let i = 0; i < 3; i++) {
    const inv = Math.abs(dir[i]) > 1e-8 ? 1 / dir[i] : 1e8;
    let t1 = (mn[i] - origin[i]) * inv;
    let t2 = (mx[i] - origin[i]) * inv;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmax < tmin || tmax < 0) return false;
  }
  return true;
}

// Compute screen-space bounding box of a layer's local corners (used for selection outlines)
export function getLayerScreenBounds(comp, layer, time, viewW, viewH, sceneData = null) {
  const cam = sceneData?.cam || getActiveCameraState(comp, time);
  const wm = getLayerWorldMatrix(comp, layer, time);
  let mn = [-120, -120, 0], mx = [120, 120, 0];
  if (layer.type === 'solid3d') {
    const entry = sceneData?.meshes?.get(layer.id);
    if (entry?.mesh?.bounds) {
      mn = entry.mesh.bounds.min;
      mx = entry.mesh.bounds.max;
    }
  } else if (layer.type === 'shape') {
    mn = [-200, -150, 0]; mx = [200, 150, 0];
  } else if (layer.type === 'text') {
    const fs = layer.textData?.fontSize?.value ?? 160;
    const lh = layer.textData?.lineHeight?.value ?? 1.2;
    const lines = String(layer.textData?.text || '').split(/\r?\n/);
    const maxLineLen = Math.max(1, ...lines.map((s) => s.length));
    const halfH = Math.max(fs * 0.65, lines.length * fs * lh * 0.5);
    mn = [-fs * maxLineLen * 0.52, -halfH, 0];
    mx = [fs * maxLineLen * 0.52, halfH, 0];
  } else if (layer.type === 'precomp') {
    mn = [-comp.width * 0.5, -comp.height * 0.5, 0]; mx = [comp.width * 0.5, comp.height * 0.5, 0];
  }
  const corners = [
    [mn[0], mn[1], mn[2]], [mx[0], mn[1], mn[2]],
    [mn[0], mx[1], mn[2]], [mx[0], mx[1], mn[2]],
    [mn[0], mn[1], mx[2]], [mx[0], mn[1], mx[2]],
    [mn[0], mx[1], mx[2]], [mx[0], mx[1], mx[2]],
  ];
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  let valid = 0;
  for (const c of corners) {
    const p = m4.project(cam.vp, m4.transformPoint(wm, c), viewW, viewH);
    if (!p) continue;
    valid++;
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  if (valid === 0) return null;
  return { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY, cx: (minX + maxX) * 0.5, cy: (minY + maxY) * 0.5 };
}
