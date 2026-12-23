// 水下鱼群：沿各自路线巡游；镜头靠近时散开，过一会儿再聚拢
import * as THREE from 'three';
import { Builder } from '../core/builder.js';
import { toonMaterial } from '../core/materials.js';
import { rng, TAU, clamp } from '../core/util.js';

function fishGeometry(back, belly, fin) {
  const b = new Builder();
  const colorFn = (x, y) => (y > 0.02 ? back : belly);
  b.sphere(0.1, { s: [1.75, 0.72, 0.42], colorFn, spec: 0.9, ws: 16, hs: 10, line: 0.8, sway: (x) => Math.pow(clamp(-x / 0.175, 0, 1), 2) * 0.4 });
  const sw = (x) => clamp((-x - 0.1) / 0.17, 0, 1) * 0.9 + 0.25;
  b.tri([-0.15, 0, 0], [-0.27, 0.078, 0], [-0.235, 0, 0], { c: fin, sway: sw, line: 0.6 });
  b.tri([-0.15, 0, 0], [-0.235, 0, 0], [-0.27, -0.078, 0], { c: fin, sway: sw, line: 0.6 });
  b.tri([0.05, 0.066, 0], [-0.075, 0.062, 0], [-0.04, 0.125, 0], { c: fin, line: 0.5 });
  for (const s of [-1, 1]) {
    b.tri([0.06, -0.01, s * 0.04], [0.0, -0.025, s * 0.045], [-0.01, -0.06, s * 0.085], { c: fin, line: 0.3 });
    b.sphere(0.016, { p: [0.12, 0.012, s * 0.031], c: 0xf4fbff, emit: 0.4, ws: 8, hs: 6, line: 0 });
    b.sphere(0.0095, { p: [0.125, 0.012, s * 0.043], c: 0x101c28, ws: 6, hs: 5, line: 0 });
  }
  return b.geometry();
}

export function buildFish(scene) {
  const species = [
    { geo: fishGeometry([0.30, 0.55, 0.72], [0.88, 0.95, 0.96], 0x7fb0c8), schools: ['A', 'E'] },
    { geo: fishGeometry([0.98, 0.58, 0.2], [1.0, 0.85, 0.55], 0xf0a040), schools: ['B'] },
    { geo: fishGeometry([0.24, 0.36, 0.46], [0.62, 0.74, 0.78], 0x4a6a7c), schools: ['C', 'D'] },
  ];
  const defs = {
    A: { n: 22, c: (t) => [15.3 + 1.5 * Math.sin(t * 0.13), -1.15 + 0.35 * Math.sin(t * 0.21), 3.6 + 5.2 * Math.sin(t * 0.092 + 1)], spread: [0.9, 0.55, 1.5], size: 1.45 },
    B: { n: 13, c: (t) => [13.9 + 1.5 * Math.cos(t * 0.11 + 2), -1.5 + 0.35 * Math.sin(t * 0.17), 11.0 + 3.0 * Math.sin(t * 0.14)], spread: [0.8, 0.45, 1.1], size: 1.55 },
    C: { n: 16, c: (t) => [14.6 + 2.0 * Math.sin(t * 0.15 + 4), -0.95 + 0.3 * Math.sin(t * 0.19 + 1), 16.3 + 0.7 * Math.sin(t * 0.23)], spread: [1.1, 0.5, 0.6], size: 1.25 },
    D: { n: 14, c: (t) => [1.6 + 2.8 * Math.cos(t * 0.12), -1.15 + 0.25 * Math.sin(t * 0.26), -2.6 + 2.6 * Math.sin(t * 0.12)], spread: [0.8, 0.4, 0.8], size: 1.2 },
    E: { n: 18, c: (t) => [8.5 + 3.8 * Math.sin(t * 0.085), -1.6 + 0.4 * Math.sin(t * 0.13), -8.0 + 2.6 * Math.cos(t * 0.11)], spread: [1.2, 0.6, 1.0], size: 1.3 },
  };
  const mat = toonMaterial({ sway: 'fish', double: true });
  const r = rng(4101);
  const schools = [];
  for (const sp of species) {
    const count = sp.schools.reduce((s, k) => s + defs[k].n, 0);
    const mesh = new THREE.InstancedMesh(sp.geo, mat, count);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.userData.castShadow = false;
    scene.add(mesh);
    let base = 0;
    for (const key of sp.schools) {
      const d = defs[key];
      const fish = [];
      for (let i = 0; i < d.n; i++) {
        let x, y, z;
        do {
          x = r.range(-1, 1);
          y = r.range(-1, 1);
          z = r.range(-1, 1);
        } while (x * x + y * y + z * z > 1);
        fish.push({ off: [x, y, z], ph: r() * TAU, f: r.range(0.5, 1.1), s: r.range(0.82, 1.18) * d.size, lag: r.range(-0.8, 0.8) });
      }
      schools.push({ ...d, key, mesh, base, fish, scatter: 0, center: new THREE.Vector3(), calmAt: -1 });
      base += d.n;
    }
  }

  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P = new THREE.Vector3(), S = new THREE.Vector3();
  const posAt = (sc, f, t, out) => {
    const c = sc.c(t + f.lag);
    const sp = sc.spread;
    const k = 1 + sc.scatter * 2.1;
    let x = c[0] + (f.off[0] * sp[0] + Math.sin(t * f.f + f.ph) * 0.28) * k;
    let y = c[1] + (f.off[1] * sp[1] + Math.sin(t * f.f * 1.3 + f.ph * 2) * 0.1) * (1 + sc.scatter * 0.7);
    let z = c[2] + (f.off[2] * sp[2] + Math.cos(t * f.f * 0.8 + f.ph) * 0.3) * k;
    const len = Math.hypot(f.off[0], f.off[2]) + 1e-3;
    x += (f.off[0] / len) * sc.scatter * 1.3;
    z += (f.off[2] / len) * sc.scatter * 1.3;
    // 限制在水中
    x = Math.min(17.55, Math.max(-4.6, x));
    z = Math.min(17.55, Math.max(-17.5, z));
    if (x < 11.35 && z > 3.6) {
      if (11.35 - x < z - 3.6) x = 11.35;
      else z = 3.6;
    }
    y = Math.min(-0.22, Math.max(-3.0, y));
    return out.set(x, y, z);
  };
  const A = new THREE.Vector3(), B = new THREE.Vector3();

  return {
    schools,
    reset() {
      for (const s of schools) {
        s.scatter = 0;
        s.calmAt = -1;
      }
    },
    step(t, camPos, dt) {
      for (const s of schools) {
        const c = s.c(t);
        const d = Math.hypot(camPos.x - c[0], camPos.y - c[1], camPos.z - c[2]);
        if (d < 6.2) s.calmAt = t + 2.2;
        const target = t < s.calmAt ? 1 : 0;
        s.scatter += (target - s.scatter) * Math.min(1, dt * (target ? 2.6 : 0.55));
      }
    },
    update(t) {
      for (const sc of schools) {
        sc.fish.forEach((f, i) => {
          posAt(sc, f, t, A);
          posAt(sc, f, t + 0.3, B);
          let dx = B.x - A.x, dy = B.y - A.y, dz = B.z - A.z;
          // 散开时朝外游
          if (sc.scatter > 0.05) {
            dx += f.off[0] * sc.scatter * 0.5;
            dz += f.off[2] * sc.scatter * 0.5;
          }
          const yaw = Math.atan2(-dz, dx);
          const pitch = clamp(Math.atan2(dy, Math.hypot(dx, dz)), -0.5, 0.5);
          Q.setFromEuler(E.set(0, yaw, pitch, 'YXZ'));
          M.compose(P.copy(A), Q, S.setScalar(f.s));
          sc.mesh.setMatrixAt(sc.base + i, M);
        });
        sc.mesh.instanceMatrix.needsUpdate = true;
      }
    },
  };
}
