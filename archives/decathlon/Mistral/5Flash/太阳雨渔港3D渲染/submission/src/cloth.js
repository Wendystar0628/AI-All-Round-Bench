import * as THREE from 'three';

// ---------------------------------------------------------------------------
// Small cloth-like meshes (flags, windsock, nets) waved in JS by vertex
// displacement. Deterministic: pose is a pure function of time T and wind.
// ---------------------------------------------------------------------------

export function makeCloth(w, h, segW = 8, segH = 5, material) {
  const geo = new THREE.PlaneGeometry(w, h, segW, segH);
  geo.translate(w / 2, 0, 0); // hang from the left edge (x=0)
  const mesh = new THREE.Mesh(geo, material);
  const base = geo.attributes.position.array.slice();
  mesh.userData.base = base;
  mesh.userData.w = w;
  mesh.userData.h = h;
  return mesh;
}

/**
 * Wave a cloth mesh. wind: 0..1+ strength, dir: wind direction angle (radians,
 * direction the cloth points toward), t: time, phase: per-cloth offset.
 * anchor: 'left' (flag on a pole) — waves grow toward the free edge.
 */
export function waveCloth(mesh, t, wind, phase = 0, opts = {}) {
  const pos = mesh.geometry.attributes.position;
  const base = mesh.userData.base;
  const w = mesh.userData.w;
  const amp = (opts.amp ?? 0.16) * (0.25 + wind);
  const freq = opts.freq ?? 5.0;
  for (let i = 0; i < pos.count; i++) {
    const x = base[i * 3];
    const y = base[i * 3 + 1];
    const u = x / w; // 0 at anchored edge
    const wave = Math.sin(t * freq + phase - u * 4.2) * amp * u
      + Math.sin(t * freq * 0.53 + phase * 1.7 - u * 2.1) * amp * 0.5 * u;
    pos.setZ(i, wave);
    pos.setY(i, y - u * u * amp * 0.35 * (0.4 + wind)); // droop
  }
  pos.needsUpdate = true;
  mesh.geometry.computeVertexNormals();
}

// triangular pennant flag
export function makePennant(size, material) {
  const shape = new THREE.Shape();
  shape.moveTo(0, size * 0.5);
  shape.lineTo(size * 1.6, 0);
  shape.lineTo(0, -size * 0.5);
  shape.closePath();
  const geo = new THREE.ShapeGeometry(shape, 4);
  const mesh = new THREE.Mesh(geo, material);
  const base = geo.attributes.position.array.slice();
  mesh.userData.base = base;
  mesh.userData.w = size * 1.6;
  mesh.userData.h = size;
  return mesh;
}

export function wavePennant(mesh, t, wind, phase = 0) {
  const pos = mesh.geometry.attributes.position;
  const base = mesh.userData.base;
  const w = mesh.userData.w;
  const amp = 0.10 * (0.3 + wind);
  for (let i = 0; i < pos.count; i++) {
    const x = base[i * 3];
    const u = Math.max(0, x) / w;
    pos.setZ(i, Math.sin(t * 6.5 + phase - u * 5.0) * amp * u);
  }
  pos.needsUpdate = true;
}
