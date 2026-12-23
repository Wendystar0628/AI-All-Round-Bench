// The three bosses. Each has its own silhouette, gait and visible phase changes.
import * as THREE from 'three';
import { Builder } from './geo.js';
import { makeUber } from './materials.js';

const ease = (x) => (x < 0 ? 0 : x > 1 ? 1 : x * x * (3 - 2 * x));
const pulse = (age, dur) => (age >= 0 && age < dur ? Math.sin((age / dur) * Math.PI) : 0);

function part(parent, mat, fn, pos) {
  const b = new Builder();
  fn(b);
  const m = new THREE.Mesh(b.build(), mat);
  m.castShadow = true;
  if (pos) m.position.set(...pos);
  parent.add(m);
  return m;
}
const bossMat = (rim, power = 0.9) => makeUber({ rim, rimPower: power, emBoost: 2.3 });

export function createBoss(type) {
  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);
  const make = { boss_wankui: wankui, boss_mirage: mirage, boss_shadow: shadow }[type];
  const model = make(body);
  return { group, body, ...model };
}

// ------------------------------------------------------------------ 万傀 botmaster
function wankui(root) {
  const mat = bossMat(0xff5a20, 0.95);
  const hub = new THREE.Group();
  hub.position.y = 1.45;
  root.add(hub);
  const core = part(hub, mat, (b) => {
    b.ico(0.56, 1, { color: 0x3a0c06, metal: 0.5, rough: 0.4 });
    for (let i = 0; i < 26; i++) {
      const y = 1 - (i / 25) * 2, r = Math.sqrt(1 - y * y), a = i * 2.39996;
      b.sphere(0.14, { pos: [Math.cos(a) * r * 0.5, y * 0.46, Math.sin(a) * r * 0.5], scale: [1, 0.8, 1], color: i % 4 === 0 ? 0xff8a1e : 0x8a2410, em: i % 4 === 0 ? 1.1 : 0.12, rough: 0.45, ws: 10, hs: 8 });
    }
  });
  const eye = part(hub, mat, (b) => {
    b.sphere(0.24, { color: 0xffd9a0, em: 0.7, rough: 0.2 });
    b.sphere(0.13, { pos: [0, 0, 0.17], color: 0xff2a10, em: 2.2 });
    b.sphere(0.055, { pos: [0, 0, 0.29], color: 0x120000, rough: 0.1 });
    b.torus(0.27, 0.055, { pos: [0, 0, 0.1], color: 0x1c0a08, metal: 0.9, rs: 28 });
  }, [0, 0.02, 0.5]);
  // cage ribs that open in later phases
  const ribs = [];
  for (let i = 0; i < 6; i++) {
    const g = new THREE.Group();
    g.rotation.y = (i / 6) * Math.PI * 2 + Math.PI / 6;
    hub.add(g);
    const r = part(g, mat, (b) => {
      b.tube([[0, -0.66, 0.12], [0, -0.46, 0.7], [0, 0.1, 0.84], [0, 0.55, 0.6], [0, 0.72, 0.14]], 0.055, { color: 0x2a1c1a, metal: 0.9, rough: 0.28, rs: 6 });
      b.cone(0.085, 0.34, 4, { pos: [0, 0.14, 0.96], rot: [Math.PI / 2, 0, 0], color: 0xff7a1e, em: 1.0 });
      b.sphere(0.075, { pos: [0, -0.46, 0.74], color: 0xffb03a, em: 1.5 });
    });
    ribs.push(r);
  }
  const crown = part(hub, mat, (b) => {
    b.torus(0.38, 0.06, { rot: [Math.PI / 2, 0, 0], color: 0x6b4a1c, metal: 0.95, rough: 0.25, rs: 30 });
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      b.cone(0.07, i % 2 ? 0.34 : 0.55, 4, { pos: [Math.cos(a) * 0.38, i % 2 ? 0.18 : 0.29, Math.sin(a) * 0.38], color: 0xc98a22, metal: 0.95, rough: 0.22 });
    }
    b.octa(0.14, { pos: [0, 0.34, 0], color: 0xff3a1a, em: 2.0 });
  }, [0, 0.72, 0]);
  const legs = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const hip = new THREE.Group();
    hip.position.set(Math.sin(a) * 0.4, 0.95, Math.cos(a) * 0.4);
    hip.rotation.y = a;
    root.add(hip);
    const leg = new THREE.Group();
    hip.add(leg);
    part(leg, mat, (b) => {
      b.tube([[0, 0, 0], [0, 0.34, 0.5], [0, 0.42, 0.8]], 0.1, { color: 0x2e1210, metal: 0.8, rough: 0.3 });
      b.tube([[0, 0.42, 0.8], [0, -0.05, 1.05], [0, -0.92, 1.12]], 0.068, { color: 0x1a0d0c, metal: 0.85, rough: 0.28 });
      b.sphere(0.14, { pos: [0, 0.42, 0.8], color: 0xff6a1e, em: 0.9 });
      b.cone(0.09, 0.24, 5, { pos: [0, -0.92, 1.12], rot: [Math.PI, 0, 0], color: 0xffb03a, em: 0.8 });
    });
    legs.push({ leg, group: i % 2 });
  }
  // puppet drones on glowing strings
  const puppets = [];
  const stringMat = new THREE.LineBasicMaterial({ color: 0xff8a3a, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, toneMapped: false });
  for (let i = 0; i < 9; i++) {
    const g = new THREE.Group();
    root.add(g);
    part(g, mat, (b) => {
      b.rbox(0.22, 0.18, 0.22, 0.04, { color: 0x24100e, metal: 0.8, rough: 0.3 });
      b.box(0.14, 0.04, 0.012, { pos: [0, 0.02, 0.114], color: 0xff2a10, em: 2.0 });
      b.cone(0.04, 0.12, 4, { pos: [0, 0.14, 0], color: 0xff8a1e, em: 1.0 });
      for (const sx of [-1, 1]) b.box(0.18, 0.015, 0.05, { pos: [sx * 0.19, 0, 0], rot: [0, 0, sx * 0.3], color: 0x6b2a14, metal: 0.7 });
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
    const line = new THREE.Line(geo, stringMat);
    line.frustumCulled = false;
    root.add(line);
    puppets.push({ g, line, a: (i / 9) * Math.PI * 2, i });
  }
  return {
    mats: [mat], height: 2.9, radius: 1.5,
    update(dt, t, s) {
      const a = pulse(s.attackAge, 0.6);
      const cast = s.casting;                  // 0..1 while winding up a surge
      const open = ease((s.bossPhase - 1) * 0.55);
      hub.position.y = 1.45 + Math.sin(t * 1.7) * 0.07 + cast * 0.45 - a * 0.4;
      core.rotation.y = t * 0.5;
      core.scale.setScalar(1 + Math.sin(t * (3 + s.bossPhase * 2)) * 0.035 * s.bossPhase + cast * 0.2);
      eye.rotation.y = Math.sin(t * 0.9) * 0.35;
      eye.scale.setScalar(1 + cast * 0.4);
      ribs.forEach((r, i) => { r.position.z = open * 0.22 + cast * 0.25 + Math.sin(t * 2 + i) * 0.015; r.rotation.x = open * 0.28; });
      crown.rotation.y = -t * (0.6 + s.bossPhase * 0.5);
      crown.position.y = 0.72 + open * 0.2 + cast * 0.3;
      for (const l of legs) {
        const p = s.phase * 5 + l.group * Math.PI;
        l.leg.rotation.x = (s.moving ? -Math.max(0, Math.sin(p)) * 0.3 : 0) - cast * 0.35 + a * 0.3;
        l.leg.rotation.y = s.moving ? Math.cos(p) * 0.22 : 0;
      }
      for (const p of puppets) {
        const on = p.i < 4 + s.bossPhase * 2;
        p.g.visible = p.line.visible = on;
        if (!on) continue;
        const ang = p.a + t * (0.5 + s.bossPhase * 0.25);
        const r = 1.55 + Math.sin(t * 1.3 + p.i) * 0.18 - cast * 0.3;
        p.g.position.set(Math.cos(ang) * r, 0.75 + Math.sin(t * 2.4 + p.i * 1.9) * 0.28 + cast * 0.9, Math.sin(ang) * r);
        p.g.rotation.y = -ang + Math.PI / 2;
        p.g.rotation.z = Math.sin(t * 3 + p.i) * 0.25;
        const arr = p.line.geometry.attributes.position.array;
        arr[0] = 0; arr[1] = hub.position.y + 0.95; arr[2] = 0;
        arr[3] = p.g.position.x; arr[4] = p.g.position.y + 0.18; arr[5] = p.g.position.z;
        p.line.geometry.attributes.position.needsUpdate = true;
      }
    },
  };
}

// ------------------------------------------------------------------ 蜃楼 mirage
// A dark manta of forged routes: flapping wings with lit edges, false signposts
// orbiting it, and flickering wireframe decoys drifting out to either side.
function mirage(root) {
  const mat = bossMat(0x3fc8ff, 0.7);
  // decoys are drawn as edges only, so they never wash out the real body
  const ghostMat = new THREE.LineBasicMaterial({ color: 0x55d8ff, transparent: true, opacity: 0.42, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const hub = new THREE.Group();
  hub.position.y = 1.3;
  root.add(hub);

  const hide = { color: 0x2c379a, metal: 0.45, rough: 0.32, em: 0.14 };
  const flat = [Math.PI / 2, 0, 0];             // lay an (x, y) outline down as (x, z)
  const manta = new THREE.Group();
  hub.add(manta);
  const hull = part(manta, mat, (b) => {
    b.octa(0.46, { scale: [0.95, 0.62, 1.75], color: 0x1b1656, metal: 0.8, rough: 0.22 });
    b.octa(0.3, { pos: [0, -0.12, -0.1], scale: [1.15, 0.6, 1.5], color: 0x0b0f2c, metal: 0.9, rough: 0.3 });
    b.octa(0.2, { pos: [0, 0.27, 0.12], scale: [0.9, 1.05, 1.35], color: 0xff3fc4, metal: 0.4, rough: 0.1, em: 0.85 });
    b.torus(0.27, 0.03, { pos: [0, 0.22, 0.12], rot: flat, color: 0xbfd8ff, metal: 0.95, rough: 0.15, rs: 24 });
    for (const sx of [-1, 1]) {
      b.tube([[sx * 0.18, 0.02, 0.62], [sx * 0.4, 0.04, 0.98], [sx * 0.27, 0.1, 1.24]], 0.055, { color: 0x24307a, metal: 0.85, rough: 0.2 });
      b.cone(0.06, 0.24, 4, { pos: [sx * 0.21, 0.12, 1.33], rot: [1.35, 0, sx * 0.5], color: 0x6ff0ff, em: 1.1 });
      b.box(0.17, 0.045, 0.05, { pos: [sx * 0.17, 0.11, 0.73], rot: [0, sx * 0.45, sx * 0.25], color: 0xff5ad8, em: 2.2 });
    }
  });
  const wings = [-1, 1].map((sx) => {
    const inner = new THREE.Group();
    manta.add(inner);
    const inMesh = part(inner, mat, (b) => {
      b.extrude([[0, 0.72], [0.45, 0.56], [0.84, 0.38], [0.84, -0.32], [0.42, -0.6], [0, -0.72]].map(([x, z]) => [x * sx, z]), 0.07, { rot: flat, ...hide });
      // violet membrane set into the dark frame, so the wing reads against the floor
      b.extrude([[0.1, 0.52], [0.62, 0.32], [0.7, -0.14], [0.34, -0.42], [0.1, -0.5]].map(([x, z]) => [x * sx, z]), 0.095, { rot: flat, color: 0x8a2ed0, metal: 0.25, rough: 0.28, em: 0.3 });
      b.tube([[sx * 0.06, 0.04, 0.73], [sx * 0.46, 0.05, 0.57], [sx * 0.84, 0.045, 0.39]], 0.028, { color: 0x6fe8ff, em: 0.55 });
      b.box(0.62, 0.02, 0.035, { pos: [sx * 0.48, 0.05, 0.08], rot: [0, sx * 0.32, 0], color: 0xc468ff, em: 0.9 });
      b.box(0.5, 0.02, 0.03, { pos: [sx * 0.42, 0.05, -0.26], rot: [0, sx * 0.55, 0], color: 0xc468ff, em: 0.7 });
    });
    const outer = new THREE.Group();
    outer.position.x = sx * 0.84;
    inner.add(outer);
    const outMesh = part(outer, mat, (b) => {
      b.extrude([[0, 0.38], [0.42, 0.16], [1.02, -0.36], [0.55, -0.28], [0, -0.32]].map(([x, z]) => [x * sx, z]), 0.05, { rot: flat, ...hide, color: 0x1c2668 });
      b.extrude([[0.05, 0.22], [0.4, 0.04], [0.74, -0.24], [0.45, -0.19], [0.05, -0.2]].map(([x, z]) => [x * sx, z]), 0.075, { rot: flat, color: 0x7a2ac4, metal: 0.25, rough: 0.28, em: 0.3 });
      b.tube([[0, 0.035, 0.39], [sx * 0.42, 0.035, 0.17], [sx * 1.01, 0.02, -0.35]], 0.024, { color: 0x6fe8ff, em: 0.6 });
      b.octa(0.07, { pos: [sx * 1.02, 0.02, -0.37], color: 0xff5ad8, em: 2.0 });
    });
    return { sx, inner, outer, inMesh, outMesh };
  });
  const tail = [];
  for (let i = 0; i < 9; i++) {
    tail.push(part(manta, mat, (b) => {
      b.octa(0.13 - i * 0.011, { scale: [1, 0.75, 2.0], color: 0x1b2260, metal: 0.85, rough: 0.2 });
      if (i % 2 === 0) b.sphere(0.05 - i * 0.003, { pos: [0, 0.07, 0], color: i % 4 ? 0x6fe8ff : 0xff5ad8, em: 1.6 });
    }));
  }
  // decoys: the same silhouette traced in light
  const decoys = [-1, 1].map((side) => {
    const g = new THREE.Group();
    hub.add(g);
    const add = (mesh, parent) => parent.add(new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry, 28), ghostMat));
    add(hull, g);
    const copies = wings.map((w) => {
      const inner = new THREE.Group(), outer = new THREE.Group();
      outer.position.x = w.outer.position.x;
      g.add(inner); inner.add(outer);
      add(w.inMesh, inner); add(w.outMesh, outer);
      return { inner, outer };
    });
    return { g, side, copies };
  });
  // the forged routing table: a ticked ring and signposts pointing every way
  const ring = part(hub, mat, (b) => {
    b.torus(1.28, 0.016, { rot: flat, color: 0x6fe8ff, em: 0.45, rs: 64 });
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      b.box(0.025, 0.02, i % 3 ? 0.07 : 0.14, { pos: [Math.cos(a) * 1.28, 0, Math.sin(a) * 1.28], rot: [0, -a + Math.PI / 2, 0], color: i % 6 ? 0x6fe8ff : 0xff5ad8, em: 0.7 });
    }
  }, [0, -0.42, 0]);
  const arrow = [[-0.2, 0.05], [0.02, 0.05], [0.02, 0.13], [0.24, 0], [0.02, -0.13], [0.02, -0.05], [-0.2, -0.05]];
  const signs = [];
  for (let i = 0; i < 6; i++) {
    const g = new THREE.Group();
    hub.add(g);
    part(g, mat, (b) => {
      b.extrude(arrow, 0.045, { color: i % 2 ? 0xff5ad8 : 0x55d8ff, metal: 0.5, rough: 0.2, em: 0.55 });
      b.box(0.022, 0.3, 0.022, { pos: [0, -0.22, 0], color: 0x2a3478, metal: 0.9 });
      b.octa(0.05, { pos: [0, -0.39, 0], color: 0xbfe8ff, em: 1.0 });
    });
    signs.push({ g, a: (i / 6) * Math.PI * 2, i });
  }
  return {
    mats: [mat], height: 2.7, radius: 1.5,
    update(dt, t, s) {
      const a = pulse(s.attackAge, 0.8);
      const storm = s.bossPhase >= 2;
      hub.position.y = 1.3 + Math.sin(t * 1.5) * 0.15 + a * 0.35;
      manta.rotation.z = Math.sin(t * 0.9) * 0.07;
      manta.rotation.x = -a * 0.22 + Math.sin(t * 1.5 + 1) * 0.04;
      const beat = t * (storm ? 4.6 : 2.7);
      for (const w of wings) {
        w.inner.rotation.z = w.sx * (Math.sin(beat) * 0.2 + a * 0.35);
        w.outer.rotation.z = w.sx * (Math.sin(beat - 0.9) * 0.34 + a * 0.2);
      }
      tail.forEach((m, i) => {
        const wave = Math.sin(t * 3 - i * 0.65);
        m.position.set(wave * i * 0.04, -0.04 + Math.cos(t * 2.4 - i * 0.6) * i * 0.018, -0.92 - i * 0.19);
        m.rotation.y = Math.cos(t * 3 - i * 0.65) * 0.25;
      });
      for (const d of decoys) {
        const drift = 1.0 + Math.sin(t * 1.3 + d.side) * 0.35 + a * 0.9 + (storm ? 0.35 : 0);
        d.g.position.set(d.side * drift, Math.sin(t * 2.1 + d.side) * 0.14, -0.3);
        d.g.visible = Math.sin(t * 9 + d.side * 2.3) > -0.45;
        d.copies.forEach((c, i) => { c.inner.rotation.z = wings[i].inner.rotation.z; c.outer.rotation.z = wings[i].outer.rotation.z; });
      }
      ghostMat.color.set(storm ? 0xff4fc8 : 0x55d8ff);
      ring.rotation.y = t * (storm ? 1.9 : 0.6);
      ring.position.y = -0.42 + (storm ? Math.sin(t * 5) * 0.05 : 0);
      ring.scale.setScalar(storm ? 1.16 + a * 0.2 : 1 + a * 0.15);
      for (const sg of signs) {
        const ang = sg.a + t * (storm ? 1.5 : 0.55);
        const r = 1.55 + Math.sin(t * 2 + sg.i * 1.7) * 0.1 + (storm ? 0.18 : 0);
        sg.g.position.set(Math.cos(ang) * r, 0.34 + Math.sin(t * 2.7 + sg.i) * 0.16, Math.sin(ang) * r);
        // each sign snaps to a new direction now and then: the routes are lies
        sg.g.rotation.y = Math.floor(t * (storm ? 2.6 : 1.1) + sg.i * 0.37) * 2.1 + sg.i;
      }
      mat.userData.u.uRim.value.set(storm ? 0xff3fb8 : 0x3fc8ff);
    },
  };
}

// ------------------------------------------------------------------ 蛰影 shadow APT
function shadow(root) {
  const mat = bossMat(0x9a3cff, 1.1);
  const eyeColor = 0xff1f45;
  const segs = [];
  const sizes = [[0.92, 0.5, 0.62], [1.06, 0.56, 0.56], [0.98, 0.52, 0.52], [0.8, 0.44, 0.46], [0.6, 0.36, 0.4]];
  let z = 0.55;
  sizes.forEach(([w, h, d], i) => {
    const seg = part(root, mat, (b) => {
      b.rbox(w, h, d, 0.16, { color: 0x140a22, metal: 0.85, rough: 0.2 });
      b.rbox(w * 0.72, h * 0.35, d * 0.8, 0.08, { pos: [0, h * 0.5, 0], color: 0x231038, metal: 0.9, rough: 0.16 });
      b.cone(0.12, 0.4 - i * 0.04, 4, { pos: [0, h * 0.82, -0.04], rot: [-0.45, 0, 0], color: 0x3a1460, metal: 0.85 });
      b.box(w * 1.02, 0.028, 0.06, { pos: [0, 0.02, 0], color: 0xb12bff, em: 1.25 });
      for (const sx of [-1, 1]) b.box(0.06, 0.06, d * 0.5, { pos: [sx * w * 0.5, h * 0.2, 0], color: eyeColor, em: 1.3 });
    }, [0, 0.72, z]);
    seg.userData = { z, i };
    segs.push(seg);
    z -= d * 0.92;
  });
  const head = new THREE.Group();
  head.position.set(0, 0.78, 1.0);
  root.add(head);
  part(head, mat, (b) => {
    b.rbox(0.66, 0.36, 0.52, 0.13, { color: 0x1a0c2c, metal: 0.85, rough: 0.2 });
    b.rbox(0.42, 0.16, 0.28, 0.06, { pos: [0, -0.13, 0.27], color: 0x0e0618, metal: 0.9 });
    for (const sx of [-1, 1]) {
      for (let k = 0; k < 3; k++) b.sphere(0.048 - k * 0.009, { pos: [sx * (0.11 + k * 0.085), 0.075 - k * 0.022, 0.265 - k * 0.03], color: eyeColor, em: 2.8 });
      b.tube([[sx * 0.24, 0.12, 0], [sx * 0.46, 0.42, -0.12], [sx * 0.36, 0.68, -0.38]], 0.055, { color: 0x3a1460, metal: 0.85, rs: 5 });
      b.cone(0.05, 0.26, 4, { pos: [sx * 0.13, -0.24, 0.36], rot: [Math.PI - 0.4, 0, sx * 0.25], color: 0xd9b8ff, metal: 0.8, rough: 0.2 });
    }
  });
  const claws = [-1, 1].map((sx) => {
    const arm = new THREE.Group();
    arm.position.set(sx * 0.52, 0.66, 0.68);
    root.add(arm);
    part(arm, mat, (b) => {
      b.tube([[0, 0, 0], [sx * 0.5, 0.2, 0.18], [sx * 0.62, 0.02, 0.62]], 0.105, { color: 0x180a28, metal: 0.85, rough: 0.22 });
      b.sphere(0.15, { pos: [sx * 0.5, 0.2, 0.18], color: 0x3a1460, metal: 0.8 });
      b.rbox(0.36, 0.3, 0.36, 0.1, { pos: [sx * 0.62, 0.0, 0.72], color: 0x221036, metal: 0.9, rough: 0.18 });
      b.torus(0.17, 0.022, { pos: [sx * 0.62, 0, 0.62], color: eyeColor, em: 1.4, rs: 20 });
    });
    const jaws = [-1, 1].map((j) => {
      const g = new THREE.Group();
      g.position.set(sx * 0.62 + j * 0.11, 0, 0.88);
      arm.add(g);
      part(g, mat, (b) => {
        b.tube([[0, 0, 0], [j * 0.14, 0.02, 0.24], [j * 0.0, 0.0, 0.52]], 0.06, { color: 0x2c1248, metal: 0.9, rough: 0.18, rs: 5 });
        b.cone(0.055, 0.18, 4, { pos: [j * 0.0, 0, 0.56], rot: [Math.PI / 2, 0, j * 0.35], color: eyeColor, em: 1.5 });
      });
      return { g, j };
    });
    return { arm, jaws, sx };
  });
  const tail = [];
  for (let i = 0; i < 7; i++) {
    const m = part(root, mat, (b) => {
      const r = 0.25 - i * 0.021;
      b.rbox(r * 2, r * 1.6, r * 1.8, r * 0.5, { color: 0x160a26, metal: 0.85, rough: 0.2 });
      b.torus(r * 0.95, 0.022, { color: i % 2 ? eyeColor : 0xb12bff, em: 1.35, rs: 18 });
      b.cone(r * 0.4, r * 1.4, 4, { pos: [0, r * 1.25, 0], color: 0x3a1460, metal: 0.85 });
    });
    tail.push(m);
  }
  const sting = part(root, mat, (b) => {
    b.octa(0.2, { scale: [1, 1, 1.4], color: 0x3a0818, metal: 0.8 });
    b.cone(0.1, 0.62, 6, { pos: [0, 0, 0.44], rot: [Math.PI / 2, 0, 0], color: eyeColor, em: 2.2 });
  });
  const legs = [];
  [-1, 1].forEach((sx) => [0.55, 0.08, -0.4, -0.86].forEach((lz, i) => {
    const l = new THREE.Group();
    l.position.set(sx * 0.42, 0.68, lz);
    root.add(l);
    part(l, mat, (b) => {
      b.tube([[0, 0, 0], [sx * 0.5, 0.34, 0.02 * i], [sx * 0.78, -0.02, 0], [sx * 0.86, -0.68, 0]], 0.062, { color: 0x1c0c30, metal: 0.88, rough: 0.22, rs: 5 });
      b.sphere(0.085, { pos: [sx * 0.5, 0.34, 0.02 * i], color: 0x7a22c8, em: 0.9 });
    });
    legs.push({ l, off: i * 1.6 + (sx > 0 ? Math.PI : 0), sx });
  }));
  // armour plates that assemble in the privilege-escalation phase
  const armour = [];
  for (let i = 0; i < 8; i++) {
    const sx = i % 2 ? 1 : -1;
    const m = part(root, mat, (b) => {
      b.extrude([[-0.24, -0.2], [0.24, -0.2], [0.3, 0.12], [0, 0.3], [-0.3, 0.12]], 0.07, { color: 0x6a5a8a, metal: 0.98, rough: 0.14 });
      b.box(0.3, 0.035, 0.09, { pos: [0, -0.04, 0], color: 0xffb02a, em: 1.2 });
    });
    m.userData = { home: new THREE.Vector3(sx * 0.62, 0.98, 0.5 - Math.floor(i / 2) * 0.42), rz: sx * -1.0, sx, i };
    armour.push(m);
  }
  let armourT = 0;
  return {
    mats: [mat], height: 2.6, radius: 1.6,
    update(dt, t, s) {
      const a = pulse(s.attackAge, 0.55);
      const rage = s.bossPhase >= 3;
      for (const seg of segs) {
        const { i } = seg.userData;
        seg.position.y = 0.72 + Math.sin(t * 2.2 - i * 0.7) * 0.035 + (s.moving ? Math.abs(Math.sin(s.phase * 5 - i)) * 0.04 : 0);
        seg.position.x = s.moving ? Math.sin(s.phase * 5 - i * 0.8) * 0.05 : 0;
      }
      head.position.z = 1.0 + a * 0.22;
      head.rotation.x = -a * 0.3 + Math.sin(t * 1.4) * 0.04;
      head.rotation.y = Math.sin(t * 0.8) * 0.14;
      for (const c of claws) {
        c.arm.rotation.y = -c.sx * (a * 0.45) + Math.sin(t * 1.3 + c.sx) * 0.05;
        c.arm.position.z = 0.68 + a * 0.3;
        const open = 0.18 + Math.max(0, Math.sin(t * 2.6 + c.sx * 1.5)) * 0.25 + (s.blocked ? Math.abs(Math.sin(t * 9)) * 0.3 : 0) - a * 0.35;
        for (const j of c.jaws) j.g.rotation.y = j.j * open;
      }
      // the tail curls up over the back and strikes forward
      const strike = pulse(s.attackAge, 0.45) + s.casting * 0.6;
      let py = 0.86, pz = -1.15, ang = 0.55;
      for (let i = 0; i < 7; i++) {
        const m = tail[i];
        ang += (rage ? 0.3 : 0.27) + strike * 0.085 + Math.sin(t * 2 - i * 0.5) * 0.015;
        py += Math.sin(ang) * 0.34;
        pz -= Math.cos(ang) * 0.34;
        m.position.set(Math.sin(t * 1.6 - i * 0.6) * 0.05 * i, py, pz);
        m.rotation.x = ang;
      }
      sting.position.set(tail[6].position.x, py + 0.16, pz + 0.34 + strike * 0.3);
      sting.rotation.x = 0.55 + strike * 0.45;
      for (const g of legs) {
        const p = s.phase * 6 + g.off;
        g.l.rotation.y = s.moving ? Math.sin(p) * 0.3 : 0;
        g.l.rotation.z = s.moving ? Math.max(0, Math.cos(p)) * 0.22 * g.sx : 0;
      }
      armourT += ((s.bossPhase >= 2 ? 1 : 0) - armourT) * Math.min(1, dt * 2.2);
      for (const m of armour) {
        const { home, rz, sx, i } = m.userData;
        m.visible = armourT > 0.02;
        const k = ease(armourT);
        m.position.set(home.x + sx * (1 - k) * 2.2, home.y + (1 - k) * (1.4 + (i % 3) * 0.5) + Math.sin(t * 2.5 + i) * 0.03, home.z + (1 - k) * Math.sin(i) * 1.2);
        m.rotation.set((1 - k) * 5, sx * 1.2 * (1 - k), rz);
      }
      mat.userData.u.uEmPulse.value = rage ? 0.9 : 0;
      mat.userData.u.uRim.value.set(rage ? 0xff2040 : 0x9a3cff);
    },
  };
}
