import * as THREE from 'three';
import { L } from './layout.js';
import { toon, flat, addOutline, GRAD_SOFT, GRAD_MID } from './materials.js';
import { catSchedule, gustState, gustDelay } from './env.js';
import { rng, TAU, clamp, lerp, smoothstep, hash1 } from './util.js';

// ---------------------------------------------------------------------------
// Life: circling gulls (with perched ones that flush when the camera pushes
// in), the harbor cat that shelters under the overturned sampan and walks the
// quay when the rain lightens, and underwater fish schools that scatter when
// watched closely.
// ---------------------------------------------------------------------------

export function createLife(scene, perchPoints) {
  const group = new THREE.Group();
  scene.add(group);
  const rand = rng(6060);

  const whiteMat = toon({ color: 0xf4f0e6, grad: GRAD_SOFT });
  const grayMat = toon({ color: 0xa8b4b8, grad: GRAD_SOFT });
  const darkMat = toon({ color: 0x3a4044, grad: GRAD_MID });
  const beakMat = toon({ color: 0xe8a03a, grad: GRAD_SOFT });

  // =====================================================================
  // Gull model (faces -z)
  // =====================================================================
  function makeGull() {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), whiteMat);
    body.scale.set(0.07, 0.065, 0.19);
    g.add(body);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.048, 8, 6), whiteMat);
    head.position.set(0, 0.03, -0.17);
    g.add(head);
    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.016, 0.06, 5), beakMat);
    beak.rotation.x = -Math.PI / 2;
    beak.position.set(0, 0.025, -0.23);
    g.add(beak);
    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.008, 4, 3), darkMat);
      eye.position.set(s * 0.03, 0.045, -0.19);
      g.add(eye);
    }
    // tail
    const tailShape = new THREE.Shape();
    tailShape.moveTo(0, 0);
    tailShape.lineTo(0.07, 0.1);
    tailShape.lineTo(-0.07, 0.1);
    tailShape.closePath();
    const tail = new THREE.Mesh(new THREE.ShapeGeometry(tailShape), grayMat);
    tail.rotation.x = -Math.PI / 2;
    tail.position.set(0, 0.01, 0.17);
    g.add(tail);
    // wings
    const wingShape = new THREE.Shape();
    wingShape.moveTo(0, 0.05);
    wingShape.lineTo(0.26, 0.13);
    wingShape.lineTo(0.44, 0.05);
    wingShape.lineTo(0.40, -0.06);
    wingShape.lineTo(0.06, -0.09);
    wingShape.closePath();
    const wingGeo = new THREE.ShapeGeometry(wingShape);
    wingGeo.rotateX(-Math.PI / 2);
    const wings = [];
    for (const s of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(s * 0.05, 0.03, -0.02);
      const wing = new THREE.Mesh(wingGeo, whiteMat);
      wing.scale.x = s;
      pivot.add(wing);
      // gray outer wing (most of the wing)
      const tipMesh = new THREE.Mesh(wingGeo, grayMat);
      tipMesh.scale.set(s * 0.62, 1, 1);
      tipMesh.position.x = s * 0.17;
      tipMesh.position.y = 0.001;
      pivot.add(tipMesh);
      g.add(pivot);
      wings.push({ pivot, s });
    }
    g.userData.wings = wings;
    return g;
  }
  function setFlap(gull, flap, fold = 0) {
    for (const w of gull.userData.wings) {
      w.pivot.rotation.z = w.s * (flap * (1 - fold) + fold * 1.25);
      w.pivot.rotation.x = fold * 0.5;
    }
  }

  // =====================================================================
  // Circling flock
  // =====================================================================
  const flock = [];
  const flockDefs = [
    { r: 9, h: 12, w: 0.32, ph: 0.0, cx: 0, cz: -3, dip: false },
    { r: 11, h: 14, w: 0.26, ph: 2.1, cx: -2, cz: -5, dip: false },
    { r: 7.5, h: 10, w: 0.38, ph: 4.2, cx: 2, cz: -1, dip: true },
    { r: 12, h: 15, w: 0.22, ph: 1.2, cx: -4, cz: -8, dip: false },
    { r: 8.5, h: 11, w: 0.30, ph: 5.3, cx: 3, cz: -6, dip: true }
  ];
  for (const d of flockDefs) {
    const g = makeGull();
    g.scale.setScalar(1.15);
    group.add(g);
    flock.push({ g, ...d, flapPh: rand() * TAU });
  }

  // =====================================================================
  // Perched gulls (flush when the camera comes close)
  // =====================================================================
  const perches = [];
  function addPerch(getPos, kind, phase) {
    const g = makeGull();
    g.scale.setScalar(1.1);
    group.add(g);
    perches.push({ g, getPos, kind, phase, takeoff: 0 });
  }
  if (perchPoints && perchPoints.length > 0) {
    addPerch(perchPoints[0].getPos ? perchPoints[0].getPos : () => perchPoints[0].pos, 'bollard', 0.3);
  }
  if (perchPoints && perchPoints.length > 2) {
    const bp = perchPoints[2];
    addPerch(bp.getPos ? bp.getPos : () => bp.pos, 'boat', 1.7);
  }
  // one floating on the water
  addPerch(() => new THREE.Vector3(-6.5, 0.10, -3.5), 'water', 3.1);

  // =====================================================================
  // Cat
  // =====================================================================
  const cat = new THREE.Group();
  const catBody = new THREE.Group();
  cat.add(catBody);
  {
    const furMat = toon({ color: 0xe8dcc8, grad: GRAD_SOFT });
    const patchMat = toon({ color: 0xd88a3a, grad: GRAD_SOFT });
    const darkFur = toon({ color: 0x6a5f52, grad: GRAD_SOFT });
    const body = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), furMat);
    body.scale.set(0.085, 0.075, 0.19);
    body.position.y = 0.16;
    catBody.add(body);
    // calico patches
    const patch1 = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6), patchMat);
    patch1.scale.set(0.075, 0.06, 0.11);
    patch1.position.set(0.03, 0.20, 0.02);
    catBody.add(patch1);
    const patch2 = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6), darkFur);
    patch2.scale.set(0.06, 0.05, 0.08);
    patch2.position.set(-0.04, 0.19, -0.06);
    catBody.add(patch2);
    // head
    const head = new THREE.Group();
    head.position.set(0, 0.22, -0.19);
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.065, 10, 8), furMat);
    head.add(skull);
    const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), toon({ color: 0xe8e0d4, grad: GRAD_SOFT }));
    muzzle.scale.set(1, 0.8, 0.9);
    muzzle.position.set(0, -0.02, -0.05);
    head.add(muzzle);
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.012, 5, 4), toon({ color: 0xd88a8a, grad: GRAD_SOFT }));
    nose.position.set(0, -0.01, -0.085);
    head.add(nose);
    for (const s of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.025, 0.05, 4), furMat);
      ear.position.set(s * 0.04, 0.06, 0.01);
      ear.rotation.z = s * 0.25;
      head.add(ear);
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.011, 5, 4), toon({ color: 0x3a4a3a, grad: GRAD_MID }));
      eye.position.set(s * 0.028, 0.012, -0.055);
      head.add(eye);
      // whiskers
      for (let w = 0; w < 2; w++) {
        const whisker = new THREE.Mesh(new THREE.CylinderGeometry(0.002, 0.002, 0.09, 3), flat(0xe8e4dc));
        whisker.rotation.z = Math.PI / 2 + s * 0.2;
        whisker.rotation.y = s * (0.3 + w * 0.25);
        whisker.position.set(s * 0.05, -0.02 - w * 0.012, -0.06);
        head.add(whisker);
      }
    }
    catBody.add(head);
    cat.userData.head = head;
    // legs
    const legs = [];
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.012, 0.13, 5), furMat);
      leg.position.set(sx * 0.05, 0.065, sz * 0.11);
      catBody.add(leg);
      legs.push({ mesh: leg, sx, sz, baseY: 0.065 });
    }
    cat.userData.legs = legs;
    // tail
    const tail = new THREE.Group();
    tail.position.set(0, 0.18, 0.17);
    let parent = tail;
    for (let i = 0; i < 3; i++) {
      const seg = new THREE.Group();
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.012 - i * 0.002, 0.014 - i * 0.002, 0.09, 5), i === 2 ? darkFur : furMat);
      m.rotation.x = Math.PI / 2;
      m.position.z = 0.045;
      seg.add(m);
      seg.position.z = i === 0 ? 0 : 0.09;
      seg.rotation.x = i === 0 ? -0.9 : -0.25;
      parent.add(seg);
      parent = seg;
    }
    catBody.add(tail);
    cat.userData.tail = tail;
  }
  cat.scale.setScalar(0.9);
  group.add(cat);

  // cat walking paths on the quay (start near the sampan stern)
  const catPaths = [
    [[-8.7, 7.5], [-10.5, 8.3], [-12.5, 9.2], [-14.5, 10.2]],
    [[-8.6, 7.2], [-10.0, 6.8], [-12.0, 7.0], [-14.0, 7.6]],
    [[-8.7, 7.8], [-9.8, 9.5], [-10.5, 11.5], [-11.0, 13.5]]
  ];
  const CAT_HOME = new THREE.Vector3(-8.0, L.quayY + 0.02, 7.3);
  function pathPoint(path, dist) {
    // arc-length walk along polyline
    let remaining = dist;
    for (let i = 0; i < path.length - 1; i++) {
      const a = path[i], b = path[i + 1];
      const segLen = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (remaining <= segLen) {
        const u = remaining / segLen;
        return {
          x: lerp(a[0], b[0], u),
          z: lerp(a[1], b[1], u),
          dx: (b[0] - a[0]) / segLen,
          dz: (b[1] - a[1]) / segLen
        };
      }
      remaining -= segLen;
    }
    const n = path.length - 1;
    const a = path[n - 1], b = path[n];
    const segLen = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return { x: b[0], z: b[1], dx: (b[0] - a[0]) / segLen, dz: (b[1] - a[1]) / segLen };
  }
  function pathLength(path) {
    let l = 0;
    for (let i = 0; i < path.length - 1; i++) l += Math.hypot(path[i + 1][0] - path[i][0], path[i + 1][1] - path[i][1]);
    return l;
  }
  // pure function of T: cat pose (position, lying factor, movement, direction)
  function catPoseAt(T) {
    const cs = catSchedule(T);
    const nPaths = catPaths.length;
    const path = catPaths[((cs.cycleIdx % nPaths) + nPaths) % nPaths];
    const plen = pathLength(path);
    let x = CAT_HOME.x, z = CAT_HOME.z, moving = 0, dirX = 0, dirZ = -1, lying = 1;
    if (cs.out) {
      const s = cs.since;
      if (s < 1.2) {
        const u = smoothstep(0, 1.2, s);
        x = lerp(CAT_HOME.x, path[0][0], u);
        z = lerp(CAT_HOME.z, path[0][1], u);
        lying = 1 - u;
        moving = u * 0.5;
        dirX = path[0][0] - CAT_HOME.x;
        dirZ = path[0][1] - CAT_HOME.z;
      } else if (s < 8.6) {
        const d = Math.min((s - 1.2) * 0.55, plen);
        const p = pathPoint(path, d);
        x = p.x; z = p.z; dirX = p.dx; dirZ = p.dz;
        lying = 0; moving = d >= plen ? 0.2 : 1;
      } else {
        const d = Math.max(0, plen - (s - 8.6) * 1.1);
        const p = pathPoint(path, d);
        x = p.x; z = p.z; dirX = -p.dx; dirZ = -p.dz;
        lying = 0; moving = 1.6;
        if (d <= 0) {
          const u = smoothstep(0, 0.8, s - 8.6 - plen / 1.1);
          x = lerp(path[0][0], CAT_HOME.x, u);
          z = lerp(path[0][1], CAT_HOME.z, u);
          lying = u;
          moving = 1 - u;
        }
      }
    }
    return { x, z, lying, moving, dirX, dirZ };
  }

  // =====================================================================
  // Fish schools
  // =====================================================================
  const fishMat = toon({ color: 0x9fc0d0, grad: GRAD_SOFT, wet: { specStrength: 0.6, shininess: 90 } });
  const fishMat2 = toon({ color: 0xb8ccb8, grad: GRAD_SOFT });
  function makeFish(mat) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6), mat);
    body.scale.set(0.045, 0.038, 0.11);
    g.add(body);
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.07, 4), mat);
    tail.rotation.x = Math.PI / 2;
    tail.scale.z = 0.4;
    tail.position.z = 0.13;
    g.add(tail);
    g.userData.tail = tail;
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.008, 4, 3), darkMat);
    eye.position.set(0.025, 0.012, -0.07);
    g.add(eye);
    const eye2 = eye.clone();
    eye2.position.x = -0.025;
    g.add(eye2);
    return g;
  }
  const schools = [];
  const schoolDefs = [
    { c: new THREE.Vector3(-15, -2.6, -8), n: 7, r: [2.2, 0.5, 1.8] },
    { c: new THREE.Vector3(2, -3.0, -11), n: 6, r: [2.5, 0.6, 2.0] },
    { c: new THREE.Vector3(-19, -3.4, -16), n: 5, r: [1.6, 0.4, 1.4] }
  ];
  for (const sd of schoolDefs) {
    const fishes = [];
    for (let i = 0; i < sd.n; i++) {
      const f = makeFish(i % 3 === 0 ? fishMat2 : fishMat);
      group.add(f);
      fishes.push({
        g: f,
        ph: [rand() * TAU, rand() * TAU, rand() * TAU, rand() * TAU],
        w: 0.25 + rand() * 0.2,
        off: [(rand() - 0.5) * 0.8, (rand() - 0.5) * 0.3, (rand() - 0.5) * 0.8]
      });
    }
    schools.push({ ...sd, fishes });
  }

  // =====================================================================
  const tmpA = new THREE.Vector3();
  const tmpB = new THREE.Vector3();
  function fishPos(sd, f, T, out) {
    const w = f.w;
    out.set(
      sd.c.x + Math.sin(T * w + f.ph[0]) * sd.r[0] + Math.sin(T * w * 2.3 + f.ph[1]) * 0.3 + f.off[0],
      sd.c.y + Math.sin(T * w * 1.7 + f.ph[2]) * sd.r[1] + f.off[1],
      sd.c.z + Math.cos(T * w * 0.9 + f.ph[3]) * sd.r[2] + f.off[2]
    );
    return out;
  }

  function update(T, camera) {
    // ---- flock ----
    for (const f of flock) {
      const a = T * f.w + f.ph;
      let h = f.h + Math.sin(T * 0.5 + f.ph) * 0.8;
      if (f.dip) {
        const dip = Math.pow(Math.max(0, Math.sin(T * 0.11 + f.ph * 2)), 6);
        h = lerp(h, 1.6, dip);
      }
      f.g.position.set(f.cx + Math.cos(a) * f.r, h, f.cz + Math.sin(a) * f.r);
      f.g.rotation.y = -a - Math.PI / 2;
      f.g.rotation.z = -0.25;
      f.g.rotation.x = Math.sin(T * 0.7 + f.ph) * 0.08;
      // flap with glide windows
      const glide = smoothstep(0.55, 0.75, Math.sin(T * 0.23 + f.flapPh));
      const flap = Math.sin(T * 9 + f.flapPh) * 0.55 * (1 - glide);
      setFlap(f.g, flap, glide * 0.85);
    }

    // ---- perched gulls (pure function of camera distance) ----
    for (const p of perches) {
      const pos = p.getPos();
      const dist = camera.position.distanceTo(pos);
      const tk = smoothstep(9, 4, dist);
      if (p.kind === 'water') {
        pos.y = 0.10 + Math.sin(T * 1.2 + p.phase) * 0.03;
      }
      if (tk < 0.02) {
        p.g.position.copy(pos);
        p.g.position.y += p.kind === 'water' ? 0.06 : 0.10;
        // face roughly toward the basin
        p.g.rotation.y = p.phase * 2.0;
        p.g.rotation.z = 0;
        p.g.rotation.x = 0;
        setFlap(p.g, Math.sin(T * 2 + p.phase) * 0.03, 1);
        // occasional preen bob
        p.g.rotation.x = Math.max(0, Math.sin(T * 0.7 + p.phase)) * 0.15;
      } else {
        // fly away from the camera, angled across the view so it stays in frame
        const away = tmpA.copy(pos).sub(camera.position);
        away.y = 0;
        if (away.lengthSq() < 0.001) away.set(1, 0, 0);
        away.normalize();
        // add a tangential component (cross with up) so the gull arcs across the view
        const tangX = -away.z, tangZ = away.x;
        away.x += tangX * 0.9;
        away.z += tangZ * 0.9;
        away.normalize();
        const lift = Math.pow(tk, 1.4);
        p.g.position.set(
          pos.x + away.x * lift * 3.6 + Math.sin(T * 2 + p.phase) * tk * 0.4,
          pos.y + lift * 2.4 + Math.sin(T * 3 + p.phase) * 0.1 * tk,
          pos.z + away.z * lift * 3.6
        );
        p.g.rotation.y = Math.atan2(-away.x, -away.z);
        p.g.rotation.z = -0.3 * tk;
        p.g.rotation.x = -0.25 * tk;
        setFlap(p.g, Math.sin(T * 16 + p.phase) * 0.7, 0);
      }
    }

    // ---- cat (pure function of T and camera) ----
    {
      const pose = catPoseAt(T);
      const prev = catPoseAt(T - 0.25);
      cat.position.set(pose.x, L.quayY + 0.02, pose.z);
      // heading: blend current and slightly-past direction (deterministic)
      let dx = pose.dirX + prev.dirX, dz = pose.dirZ + prev.dirZ;
      const dl = Math.hypot(dx, dz) || 1;
      cat.rotation.y = Math.atan2(-dx / dl, -dz / dl);
      // lying vs standing (direct, no per-frame lerp)
      catBody.scale.y = lerp(1, 0.55, pose.lying);
      // walk cycle
      const legSwing = Math.sin(T * 10) * 0.5 * Math.min(1, pose.moving);
      for (const leg of cat.userData.legs) {
        leg.mesh.rotation.x = legSwing * leg.sz * (pose.moving > 1 ? 1.6 : 1);
        leg.mesh.position.y = leg.baseY - pose.lying * 0.03;
      }
      catBody.position.y = Math.abs(Math.sin(T * 10)) * 0.015 * Math.min(1, pose.moving);
      // tail wag
      cat.userData.tail.rotation.y = Math.sin(T * 2.2) * 0.3 + Math.sin(T * 5.1) * 0.1;
      cat.userData.tail.rotation.x = -0.2 + pose.lying * 0.5;
      // look at the camera when it comes close
      const dCam = camera.position.distanceTo(cat.position);
      const look = smoothstep(5.5, 2.5, dCam);
      const head = cat.userData.head;
      head.rotation.x = -0.45 * look + pose.lying * 0.3;
      if (look > 0.01) {
        const toCam = tmpB.copy(camera.position).sub(cat.position);
        const localYaw = Math.atan2(toCam.x, toCam.z) - cat.rotation.y;
        let ly = localYaw;
        while (ly > Math.PI) ly -= TAU;
        while (ly < -Math.PI) ly += TAU;
        head.rotation.y = clamp(ly, -0.8, 0.8) * look;
      } else {
        head.rotation.y = Math.sin(T * 0.6) * 0.25;
      }
    }

    // ---- fish ----
    for (const sd of schools) {
      const dCam = camera.position.distanceTo(sd.c);
      const scatter = smoothstep(9, 4, dCam);
      for (const f of sd.fishes) {
        fishPos(sd, f, T, tmpA);
        // scatter away from the school center when watched
        if (scatter > 0.01) {
          const dx = tmpA.x - sd.c.x, dy = tmpA.y - sd.c.y, dz = tmpA.z - sd.c.z;
          const dl = Math.hypot(dx, dy, dz) || 1;
          tmpA.x += (dx / dl) * scatter * 2.2;
          tmpA.y += (dy / dl) * scatter * 1.2 + scatter * 0.4;
          tmpA.z += (dz / dl) * scatter * 2.2;
        }
        f.g.position.copy(tmpA);
        // heading from finite difference
        fishPos(sd, f, T + 0.06, tmpB);
        if (scatter > 0.01) {
          tmpB.x += (tmpB.x - sd.c.x) * scatter * 0.5;
          tmpB.z += (tmpB.z - sd.c.z) * scatter * 0.5;
        }
        const dx = tmpB.x - tmpA.x, dz = tmpB.z - tmpA.z;
        if (Math.hypot(dx, dz) > 0.0001) {
          f.g.rotation.y = Math.atan2(-dx, -dz);
        }
        f.g.rotation.z = Math.sin(T * 2 + f.ph[0]) * 0.1;
        f.g.userData.tail.rotation.y = Math.sin(T * (10 + scatter * 8) + f.ph[1]) * 0.5;
      }
    }
  }

  return { group, update, cat, flock, perches, schools };
}
