// Six intruder types. Hostile palette: dark carapace with magenta / red / orange
// light and a warm rim so they separate from the cool scenery.
import * as THREE from 'three';
import { Builder } from './geo.js';
import { makeUber, makeGlow } from './materials.js';

const ease = (x) => (x < 0 ? 0 : x > 1 ? 1 : x * x * (3 - 2 * x));
const pulse = (age, dur) => (age >= 0 && age < dur ? Math.sin((age / dur) * Math.PI) : 0);

const geoCache = new Map();
function geo(key, fn) {
  let g = geoCache.get(key);
  if (!g) { const b = new Builder(); fn(b); g = b.build(); g.userData.shared = true; geoCache.set(key, g); }
  return g;
}
function add(parent, mat, key, fn, pos) {
  const m = new THREE.Mesh(geo(key, fn), mat);
  m.castShadow = true;
  if (pos) m.position.set(...pos);
  parent.add(m);
  return m;
}

export function enemyMaterial(rim = 0xff3b6a, power = 0.85) {
  return makeUber({ rim, rimPower: power, emBoost: 2.3 });
}

export function createEnemy(type) {
  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);
  const make = { worm, flood, trojan, ransom, hotspot, packer }[type];
  const model = make(body);
  // enlarge for readability at the default whole-map view
  const k = { worm: 1.42, flood: 1.18, trojan: 1.22, ransom: 1.22, hotspot: 1.3, packer: 1.22 }[type];
  group.scale.setScalar(k);
  return { group, body, ...model, height: model.height * k, radius: model.radius * k, scale: k };
}

// ------------------------------------------------------------------ worm
function worm(root) {
  const mat = enemyMaterial(0xff2d7a, 0.9);
  const segs = [];
  const sizes = [0.19, 0.175, 0.162, 0.145, 0.122, 0.095];
  let z = 0.36;
  sizes.forEach((r, i) => {
    const seg = add(root, mat, `worm-seg-${i}`, (b) => {
      b.sphere(r, { scale: [1, 0.78, 0.92], color: 0x4a0f33, metal: 0.55, rough: 0.28, ws: 12, hs: 9 });
      b.sphere(r * 0.86, { pos: [0, r * 0.3, 0], scale: [1.02, 0.6, 0.55], color: 0x8a1f52, metal: 0.6, rough: 0.22, ws: 12, hs: 8 });
      b.octa(r * 0.3, { pos: [0, r * 0.74, 0], scale: [0.7, 1.1, 1.5], color: i % 2 ? 0xff2d6f : 0xff77b0, em: 1.5 });
      b.torus(r * 0.8, r * 0.07, { pos: [0, 0, -r * 0.55], color: 0xff2d6f, em: 0.65, rs: 14, ts: 4 });
      for (const sx of [-1, 1]) {
        b.cone(r * 0.17, r * 1.05, 5, { pos: [sx * r * 1.12, -r * 0.42, 0], rot: [0, 0, sx * 2.35], color: 0x20081a, metal: 0.8, rough: 0.3 });
      }
      if (i === sizes.length - 1) b.cone(r * 0.42, r * 2.2, 5, { pos: [0, 0.02, -r * 1.6], rot: [-Math.PI / 2, 0, 0], color: 0xff2d6f, em: 1.1 });
    });
    seg.userData = { z, r, i };
    segs.push(seg);
    z -= r * 1.3;
  });
  const head = new THREE.Group();
  root.add(head);
  add(head, mat, 'worm-head', (b) => {
    b.sphere(0.18, { scale: [1.05, 0.82, 1.12], color: 0x5c1240, metal: 0.6, rough: 0.24, ws: 14, hs: 10 });
    b.dome(0.17, { pos: [0, 0.035, -0.01], scale: [1.08, 0.85, 1.14], color: 0x2a0820, metal: 0.75, rough: 0.2 });
    for (const sx of [-1, 1]) {
      b.sphere(0.045, { pos: [sx * 0.095, 0.085, 0.14], color: 0xffe14d, em: 2.2 });
      b.cone(0.022, 0.24, 5, { pos: [sx * 0.08, 0.2, -0.02], rot: [-0.5, 0, -sx * 0.4], color: 0xff2d6f, em: 1.0 });
    }
  });
  const jaws = [-1, 1].map((sx) => {
    const j = new THREE.Group();
    j.position.set(sx * 0.09, -0.03, 0.17);
    head.add(j);
    add(j, mat, `worm-jaw${sx}`, (b) => {
      b.tube([[0, 0, 0], [sx * 0.07, -0.01, 0.1], [sx * 0.01, -0.02, 0.2]], 0.024, { color: 0xffd0e0, metal: 0.7, rough: 0.25, rs: 5 });
      b.cone(0.024, 0.07, 5, { pos: [0, -0.02, 0.22], rot: [Math.PI / 2, 0, sx * 0.6], color: 0xff2d6f, em: 1.3 });
    });
    return j;
  });
  return {
    mats: [mat], height: 0.6, radius: 0.45,
    update(dt, t, s) {
      const a = pulse(s.attackAge, 0.35);
      const gait = s.moving ? 9 : 2.4;
      const amp = s.moving ? 0.085 : 0.035;
      segs.forEach((seg) => {
        const { z: sz, r, i } = seg.userData;
        const w = Math.sin(s.phase * gait - i * 0.95);
        seg.position.set(w * amp * (0.35 + i * 0.17), r * 0.82 + Math.abs(Math.cos(s.phase * gait - i * 0.95)) * (s.moving ? 0.035 : 0.008), sz - a * 0.02 * i);
        seg.rotation.y = Math.cos(s.phase * gait - i * 0.95) * (s.moving ? 0.3 : 0.1);
      });
      head.position.set(Math.sin(s.phase * gait + 0.95) * amp * 0.3, 0.2 + a * 0.17, 0.52 + a * 0.16);
      head.rotation.x = -a * 0.5 + (s.blocked ? Math.sin(t * 7 + s.id) * 0.1 : 0);
      const open = s.blocked || a > 0 ? 0.35 + Math.abs(Math.sin(t * 14)) * 0.45 : 0.12 + Math.abs(Math.sin(t * 5 + s.id)) * 0.18;
      jaws[0].rotation.y = -open + a * 0.7;
      jaws[1].rotation.y = open - a * 0.7;
    },
  };
}

// ------------------------------------------------------------------ flood
function flood(root) {
  const mat = enemyMaterial(0xff6a2a, 0.9);
  const core = new THREE.Group();
  core.position.y = 0.6;
  root.add(core);
  add(core, mat, 'flood-core', (b) => {
    b.ico(0.37, 1, { color: 0x30080a, metal: 0.65, rough: 0.35 });
    b.ico(0.3, 0, { rot: [0.5, 0.3, 0], scale: 1.28, color: 0x6b1210, metal: 0.55, rough: 0.3 });
    for (let i = 0; i < 14; i++) {
      const y = 1 - (i / 13) * 2, r = Math.sqrt(1 - y * y), a = i * 2.39996;
      const d = new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d);
      const e = new THREE.Euler().setFromQuaternion(q);
      b.cone(0.07, 0.3, 5, { pos: [d.x * 0.46, d.y * 0.46, d.z * 0.46], rot: [e.x, e.y, e.z], color: 0xff4a24, em: 0.85 });
    }
    b.sphere(0.13, { pos: [0, 0.05, 0.33], color: 0xffd23a, em: 2.2 });
    b.torus(0.17, 0.03, { pos: [0, 0.05, 0.35], color: 0x1a0405, metal: 0.9, rs: 20 });
  });
  const swarms = [0, 1, 2].map((k) => {
    const g = new THREE.Group();
    g.position.y = 0.6;
    g.rotation.set(k * 0.9, 0, k * 0.6 - 0.5);
    root.add(g);
    add(g, mat, `flood-swarm-${k}`, (b) => {
      const n = 9;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + k;
        const r = 0.58 + ((i * 5 + k) % 3) * 0.07;
        const y = Math.sin(a * 3 + k) * 0.09;
        const sz = 0.085 + ((i + k) % 3) * 0.028;
        b.box(sz, sz, sz, { pos: [Math.cos(a) * r, y, Math.sin(a) * r], rot: [a, a * 1.7, k], color: (i + k) % 3 === 0 ? 0xffb03a : (i + k) % 3 === 1 ? 0xff3a2a : 0x9a1c20, em: (i + k) % 3 === 2 ? 0.45 : 1.25 });
        b.box(0.012, 0.012, sz * 2.4, { pos: [Math.cos(a - 0.17) * r, y, Math.sin(a - 0.17) * r], rot: [0, -a + 0.17, 0], color: 0xff6a2a, em: 0.9 });
      }
    });
    return g;
  });
  // stubby treads so it reads as heavy
  const feet = [-1, 1].map((sx) => add(root, mat, `flood-foot${sx}`, (b) => {
    b.rbox(0.2, 0.14, 0.5, 0.06, { color: 0x24090b, metal: 0.8, rough: 0.35 });
    for (let i = -2; i <= 2; i++) b.box(0.215, 0.03, 0.04, { pos: [0, 0.07, i * 0.09], color: 0xff5a24, em: 0.7 });
  }, [sx * 0.3, 0.08, 0]));
  return {
    mats: [mat], height: 1.25, radius: 0.7,
    update(dt, t, s) {
      const a = pulse(s.attackAge, 0.55);
      const wind = s.attackAge > 1.4 ? Math.min(1, (s.attackAge - 1.4) / 0.5) : 0;
      const roll = s.moving ? s.phase * 3.2 : 0;
      core.rotation.x = Math.sin(roll) * 0.16;
      core.rotation.z = Math.cos(roll * 0.5) * 0.12;
      const squash = 1 + Math.sin(s.phase * 6) * (s.moving ? 0.05 : 0.02);
      core.scale.set(1 + a * 0.25 - wind * 0.1, squash - a * 0.28 + wind * 0.12, 1 + a * 0.3 - wind * 0.15);
      core.position.z = a * 0.45 - wind * 0.18;
      core.position.y = 0.6 + Math.sin(s.phase * 6) * 0.04 - a * 0.12;
      swarms.forEach((g, k) => {
        g.rotation.y += dt * (1.6 + k * 0.7) * (s.blocked ? 2.3 : 1) * (k % 2 ? -1 : 1);
        const tight = 1 - wind * 0.3 + a * 0.35;
        g.scale.setScalar(tight);
        g.position.copy(core.position);
      });
      feet.forEach((f, i) => { f.position.z = s.moving ? Math.sin(s.phase * 6 + i * Math.PI) * 0.12 : 0; f.position.y = 0.08 + (s.moving ? Math.max(0, Math.cos(s.phase * 6 + i * Math.PI)) * 0.06 : 0); });
    },
  };
}

// ------------------------------------------------------------------ trojan
function trojan(root) {
  const mat = enemyMaterial(0xc44bff, 0.9);
  const shellMat = makeUber({ rim: 0x7ad8ff, rimPower: 0.9, emBoost: 1.5 });
  // disguise: an innocent looking data packet
  const shell = new THREE.Group();
  shell.position.y = 0.38;
  root.add(shell);
  add(shell, shellMat, 'trojan-shell', (b) => {
    b.rbox(0.5, 0.38, 0.62, 0.07, { color: 0x9fd4ff, metal: 0.3, rough: 0.3, em: 0.18 });
    b.box(0.515, 0.05, 0.635, { pos: [0, 0.08, 0], color: 0x3aa8ff, em: 1.1 });
    b.box(0.515, 0.03, 0.635, { pos: [0, -0.07, 0], color: 0x3aa8ff, em: 0.8 });
    for (let i = 0; i < 4; i++) b.box(0.3 - (i % 2) * 0.1, 0.012, 0.045, { pos: [-0.04, 0.196, -0.2 + i * 0.12], color: 0x1b5f9e, em: 0.5 });
    for (const [x, z] of [[-0.25, -0.31], [0.25, -0.31], [-0.25, 0.31], [0.25, 0.31]]) b.box(0.06, 0.06, 0.06, { pos: [x, 0.17, z], color: 0xffffff, em: 0.7 });
    b.box(0.09, 0.09, 0.012, { pos: [0, 0, 0.318], color: 0xffffff, em: 0.9 });
  });
  const horse = new THREE.Group();
  root.add(horse);
  add(horse, mat, 'trojan-body', (b) => {
    b.rbox(0.36, 0.32, 0.66, 0.09, { pos: [0, 0.52, -0.04], color: 0x2a0f4d, metal: 0.65, rough: 0.26 });
    for (let i = -2; i <= 2; i++) b.box(0.375, 0.25, 0.035, { pos: [0, 0.52, i * 0.12 - 0.04], color: 0x180830, metal: 0.8, rough: 0.3 });
    b.box(0.385, 0.035, 0.5, { pos: [0, 0.56, -0.04], color: 0xb04dff, em: 1.35 });
    // hollow hatch with red payload glow
    b.box(0.19, 0.012, 0.22, { pos: [0, 0.355, -0.04], color: 0xff2a4a, em: 1.8 });
    b.tube([[0, 0.62, -0.36], [0, 0.55, -0.52], [0, 0.34, -0.58]], 0.035, { color: 0xb04dff, em: 0.9, rs: 5 });
  });
  const neck = new THREE.Group();
  neck.position.set(0, 0.62, 0.25);
  horse.add(neck);
  add(neck, mat, 'trojan-head', (b) => {
    b.rbox(0.17, 0.4, 0.2, 0.05, { pos: [0, 0.14, 0.06], rot: [0.5, 0, 0], color: 0x2a0f4d, metal: 0.65, rough: 0.26 });
    b.rbox(0.2, 0.19, 0.4, 0.06, { pos: [0, 0.32, 0.25], rot: [0.28, 0, 0], color: 0x391566, metal: 0.65, rough: 0.24 });
    b.rbox(0.15, 0.11, 0.16, 0.04, { pos: [0, 0.25, 0.43], rot: [0.28, 0, 0], color: 0x180830, metal: 0.8 });
    for (const sx of [-1, 1]) {
      b.sphere(0.035, { pos: [sx * 0.095, 0.37, 0.3], color: 0xff2a4a, em: 2.6 });
      b.cone(0.038, 0.14, 4, { pos: [sx * 0.065, 0.47, 0.13], rot: [-0.25, 0, -sx * 0.2], color: 0xb04dff, em: 0.9 });
    }
    for (let i = 0; i < 5; i++) b.cone(0.035, 0.15, 4, { pos: [0, 0.38 - i * 0.085, 0.07 - i * 0.075], rot: [-0.9, 0, 0], color: 0xff3df0, em: 1.2 });
  });
  const legs = [[-0.15, 0.2], [0.15, 0.2], [-0.15, -0.28], [0.15, -0.28]].map(([x, z], i) => {
    const hip = new THREE.Group();
    hip.position.set(x, 0.44, z);
    horse.add(hip);
    add(hip, mat, 'trojan-thigh', (b) => {
      b.sphere(0.065, { color: 0xb04dff, em: 0.8 });
      b.rbox(0.09, 0.24, 0.1, 0.03, { pos: [0, -0.11, 0], color: 0x2a0f4d, metal: 0.7, rough: 0.28 });
    });
    const knee = new THREE.Group();
    knee.position.y = -0.22;
    hip.add(knee);
    add(knee, mat, 'trojan-shin', (b) => {
      b.cyl(0.028, 0.04, 0.2, 7, { pos: [0, -0.09, 0], color: 0x8c6ad0, metal: 0.85, rough: 0.25 });
      b.rbox(0.11, 0.05, 0.13, 0.02, { pos: [0, -0.195, 0.01], color: 0xb04dff, em: 0.9 });
    });
    return { hip, knee, off: [0, Math.PI, Math.PI, 0][i] };
  });
  return {
    mats: [mat, shellMat], height: 1.2, radius: 0.5,
    update(dt, t, s) {
      const r = ease(s.revealedAge / 0.55);   // 0 = still a packet, 1 = unfolded
      const hidden = !s.revealed;
      // shell
      shell.visible = hidden || r < 1;
      shellMat.userData.u.uDissolve.value = Math.max(shellMat.userData.u.uDissolve.value, hidden ? 0 : r);
      const glitch = hidden && Math.sin(t * 7.3 + s.id * 3) > 0.93;
      shell.position.set(glitch ? Math.sin(t * 90) * 0.05 : 0, 0.38 + Math.sin(s.phase * 3) * 0.04 + (hidden ? 0 : r * 0.35), 0);
      shell.scale.setScalar(hidden ? 1 : 1 + r * 0.35);
      shell.rotation.y = hidden ? 0 : r * 1.4;
      shellMat.userData.u.uRim.value.set(glitch ? 0xff2a5a : 0x7ad8ff);
      // horse
      horse.visible = !hidden;
      horse.scale.set(0.35 + 0.65 * r, 0.15 + 0.85 * r, 0.5 + 0.5 * r);
      const a = pulse(s.attackAge, 0.4);
      const run = s.moving ? s.phase * 7.5 : 0;
      for (const l of legs) {
        const sw = s.moving ? Math.sin(run + l.off) : 0;
        l.hip.rotation.x = sw * 0.62;
        l.knee.rotation.x = s.moving ? Math.max(0, Math.cos(run + l.off)) * 0.85 : 0.05;
      }
      legs[0].hip.rotation.x -= a * 1.2;
      legs[1].hip.rotation.x -= a * 1.0;
      horse.position.y = s.moving ? Math.abs(Math.sin(run)) * 0.05 : 0;
      horse.rotation.x = -a * 0.35;
      neck.rotation.x = Math.sin(run * 1.0) * 0.08 + a * 0.7 - 0.05;
    },
  };
}

// ------------------------------------------------------------------ ransom
function ransom(root) {
  const mat = enemyMaterial(0xff2a40, 0.85);
  const float = new THREE.Group();
  float.position.y = 0.55;
  root.add(float);
  add(float, mat, 'ransom-body', (b) => {
    b.rbox(0.7, 0.54, 0.36, 0.1, { color: 0x4c0a14, metal: 0.8, rough: 0.26 });
    b.rbox(0.74, 0.09, 0.4, 0.03, { pos: [0, 0.19, 0], color: 0x9a6a1c, metal: 0.95, rough: 0.28 });
    b.rbox(0.74, 0.09, 0.4, 0.03, { pos: [0, -0.21, 0], color: 0x9a6a1c, metal: 0.95, rough: 0.28 });
    for (const [x, y] of [[-0.3, 0.19], [0.3, 0.19], [-0.3, -0.21], [0.3, -0.21]]) b.sphere(0.028, { pos: [x, y, 0.2], color: 0xffd97a, em: 0.5, metal: 0.9 });
    b.cyl(0.155, 0.155, 0.05, 24, { pos: [0, 0.0, 0.18], rot: [Math.PI / 2, 0, 0], color: 0x10040a, metal: 0.85 });
    b.torus(0.155, 0.022, { pos: [0, 0.0, 0.21], color: 0xff2240, em: 1.5, rs: 28 });
    // brow spikes
    for (const sx of [-1, 1]) {
      b.cone(0.06, 0.22, 4, { pos: [sx * 0.34, 0.33, 0], rot: [0, 0, -sx * 0.6], color: 0x2a050c, metal: 0.85 });
      b.box(0.17, 0.035, 0.02, { pos: [sx * 0.19, 0.13, 0.19], rot: [0, 0, sx * 0.38], color: 0xff2240, em: 1.6 });
    }
  });
  const eye = add(float, mat, 'ransom-eye', (b) => {
    b.cyl(0.062, 0.062, 0.03, 18, { rot: [Math.PI / 2, 0, 0], color: 0xff5a3a, em: 2.4 });
    b.box(0.048, 0.12, 0.03, { pos: [0, -0.06, 0], color: 0xff5a3a, em: 2.4 });
  }, [0, 0.025, 0.235]);
  const shackle = new THREE.Group();
  shackle.position.set(-0.21, 0.27, 0);
  float.add(shackle);
  add(shackle, mat, 'ransom-shackle', (b) => {
    b.torus(0.21, 0.058, { pos: [0.21, 0.15, 0], color: 0xc9cbd6, metal: 0.95, rough: 0.2, arc: Math.PI, rs: 24, ts: 10 });
    for (const x of [0, 0.42]) b.cyl(0.058, 0.058, 0.18, 10, { pos: [x, 0.07, 0], color: 0xc9cbd6, metal: 0.95, rough: 0.2 });
  });
  const chains = [-1, 1].map((sx) => {
    const c = new THREE.Group();
    c.position.set(sx * 0.37, -0.05, 0);
    float.add(c);
    add(c, mat, 'ransom-chain', (b) => {
      for (let i = 0; i < 4; i++) b.torus(0.055, 0.017, { pos: [0, -i * 0.085, 0], rot: [0, i % 2 ? Math.PI / 2 : 0, 0], color: 0xa8812c, metal: 0.95, rough: 0.3, rs: 12, ts: 5 });
      b.rbox(0.13, 0.11, 0.07, 0.02, { pos: [0, -0.38, 0], color: 0x6b0f1c, metal: 0.8 });
      b.torus(0.04, 0.012, { pos: [0, -0.32, 0], color: 0xc9cbd6, metal: 0.95, arc: Math.PI, rs: 10 });
      b.box(0.022, 0.045, 0.012, { pos: [0, -0.38, 0.042], color: 0xff5a3a, em: 1.8 });
    });
    return c;
  });
  const legs = [[-0.22, 0.1], [0.22, 0.1], [-0.2, -0.12], [0.2, -0.12]].map(([x, z], i) => {
    const l = add(root, mat, 'ransom-claw', (b) => {
      b.tube([[0, 0.3, 0], [0.06, 0.17, 0], [0.02, 0.0, 0]], 0.028, { color: 0x2a050c, metal: 0.85, rs: 5 });
      b.cone(0.028, 0.08, 4, { pos: [0.02, 0.0, 0.02], rot: [Math.PI, 0, 0], color: 0xff2240, em: 1.0 });
    }, [x, 0, z]);
    l.scale.x = x < 0 ? -1 : 1;
    l.userData.off = i * 1.7;
    return l;
  });
  const flare = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), makeGlow(0xff2a50, { opacity: 0.7 }));
  flare.position.set(0, 0.0, 0.3);
  float.add(flare);
  return {
    mats: [mat], height: 1.45, radius: 0.55,
    update(dt, t, s) {
      const a = pulse(s.attackAge, 0.6);
      float.position.y = 0.55 + Math.sin(t * 2.3 + s.id) * 0.055 + a * 0.12;
      float.rotation.z = Math.sin(s.phase * 3.4) * (s.moving ? 0.08 : 0.02);
      float.rotation.x = -a * 0.28;
      shackle.rotation.y = a * 1.15;
      shackle.position.y = 0.27 + a * 0.1;
      eye.scale.setScalar(1 + a * 0.75 + Math.sin(t * 5) * 0.05);
      flare.scale.setScalar(Math.max(0.001, a * 1.5));
      chains.forEach((c, i) => { c.rotation.x = Math.sin(s.phase * 4 + i * 2) * 0.3 + a * 0.6; c.rotation.z = (i ? 1 : -1) * (0.15 + a * 0.6); });
      for (const l of legs) { l.position.y = s.moving ? Math.max(0, Math.sin(s.phase * 8 + l.userData.off)) * 0.1 : 0; }
    },
  };
}

// ------------------------------------------------------------------ rogue access point
function hotspot(root) {
  const mat = enemyMaterial(0xff4fd8, 0.9);
  const hull = new THREE.Group();
  root.add(hull);
  add(hull, mat, 'ap-body', (b) => {
    b.sphere(0.2, { scale: [1, 0.62, 1.25], color: 0x3a0d38, metal: 0.65, rough: 0.24, ws: 16, hs: 12 });
    b.torus(0.21, 0.022, { rot: [Math.PI / 2, 0, 0], scale: [1, 1.22, 1], color: 0xff4fd8, em: 1.4, rs: 30 });
    b.sphere(0.075, { pos: [0, -0.02, 0.24], color: 0xff2a70, em: 2.4 });
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      b.tube([[sx * 0.12, 0, sz * 0.1], [sx * 0.28, 0.05, sz * 0.26], [sx * 0.36, 0.05, sz * 0.34]], 0.026, { color: 0x1a0618, metal: 0.85, rs: 5 });
      b.cyl(0.05, 0.05, 0.09, 8, { pos: [sx * 0.36, 0.07, sz * 0.34], color: 0x561450, metal: 0.8 });
      b.torus(0.19, 0.012, { pos: [sx * 0.36, 0.11, sz * 0.34], rot: [Math.PI / 2, 0, 0], color: 0x8a2a80, em: 0.55, rs: 24, ts: 4 });
    }
    for (const sx of [-1, 1]) {
      b.cyl(0.012, 0.018, 0.34, 6, { pos: [sx * 0.08, 0.24, -0.1], rot: [-0.25, 0, -sx * 0.3], color: 0xd8b0d8, metal: 0.9 });
      b.sphere(0.028, { pos: [sx * 0.13, 0.4, -0.14], color: 0xff4fd8, em: 2.2 });
    }
  });
  const rotors = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sz]) => add(hull, mat, 'ap-rotor', (b) => {
    for (const r of [0, Math.PI / 2]) b.box(0.34, 0.008, 0.032, { rot: [0, r, 0], color: 0xffb0ee, em: 0.55, metal: 0.4 });
  }, [sx * 0.36, 0.13, sz * 0.34]));
  const waves = [0, 1, 2].map((i) => {
    const m = new THREE.Mesh(new THREE.TorusGeometry(0.16 + i * 0.11, 0.014, 4, 20, Math.PI * 0.6), makeGlow(0xff4fd8, { opacity: 0.7 }));
    m.rotation.z = Math.PI * 0.2;
    m.position.set(0, 0.3, -0.1);
    hull.add(m);
    return m;
  });
  return {
    mats: [mat], height: 0.75, radius: 0.55,
    update(dt, t, s) {
      hull.rotation.z = Math.sin(t * 3 + s.id) * 0.12;
      hull.rotation.x = 0.2 + Math.sin(t * 2.2 + s.id) * 0.05;
      hull.position.y = Math.sin(t * 4 + s.id) * 0.08;
      rotors.forEach((r, i) => { r.rotation.y += dt * (i % 2 ? 41 : -37); });
      waves.forEach((w, i) => { w.material.opacity = 0.12 + 0.75 * Math.max(0, Math.sin(t * 7 - i * 1.3)); });
    },
  };
}

// ------------------------------------------------------------------ packer
function packer(root) {
  const mat = enemyMaterial(0xff9a1e, 0.85);
  const hull = new THREE.Group();
  hull.position.y = 0.34;
  root.add(hull);
  add(hull, mat, 'packer-body', (b) => {
    b.rbox(0.6, 0.24, 0.78, 0.1, { color: 0x3a2406, metal: 0.75, rough: 0.3 });
    b.box(0.615, 0.035, 0.7, { color: 0xffa41f, em: 0.85 });
    b.rbox(0.34, 0.2, 0.22, 0.06, { pos: [0, 0.02, 0.46], color: 0x241503, metal: 0.8 });
    for (const sx of [-1, 1]) {
      b.sphere(0.045, { pos: [sx * 0.1, 0.07, 0.57], color: 0xfff06a, em: 2.4 });
      b.tube([[sx * 0.12, -0.04, 0.55], [sx * 0.22, -0.06, 0.66], [sx * 0.08, -0.08, 0.73]], 0.03, { color: 0xc87a18, metal: 0.8, rs: 5 });
    }
  });
  // layered shell that opens when it casts
  const shells = [-1, 1].map((sx) => {
    const g = new THREE.Group();
    g.position.set(0, 0.12, -0.06);
    hull.add(g);
    add(g, mat, `packer-shell${sx}`, (b) => {
      for (let k = 0; k < 3; k++) {
        b.add(new THREE.SphereGeometry(0.42 - k * 0.085, 14, 8, sx > 0 ? -Math.PI / 2 : Math.PI / 2, Math.PI, 0, Math.PI * 0.42), { pos: [sx * 0.012 * k, k * 0.07, -k * 0.03], scale: [0.95, 0.9, 1.1], color: k % 2 ? 0xd88a14 : 0x6b4308, metal: 0.8, rough: 0.28, em: k === 2 ? 0.5 : 0 });
      }
      for (let i = 0; i < 3; i++) b.prism(0.07, 0.03, 6, { pos: [sx * 0.21, 0.26, -0.18 + i * 0.17], rot: [0, 0, -sx * 0.55], color: 0xffd23a, em: 1.3 });
    });
    return { g, sx };
  });
  const emitter = add(hull, mat, 'packer-emitter', (b) => {
    b.cyl(0.035, 0.05, 0.22, 8, { color: 0x2a1a04, metal: 0.9 });
    b.octa(0.1, { pos: [0, 0.19, 0], scale: [1, 1.35, 1], color: 0xffe14d, em: 2.0 });
    b.torus(0.15, 0.015, { pos: [0, 0.19, 0], rot: [Math.PI / 2, 0, 0], color: 0xffa41f, em: 1.3, rs: 24 });
  }, [0, 0.42, -0.08]);
  const legs = [];
  [-1, 1].forEach((sx) => [0.27, 0.0, -0.27].forEach((z, i) => {
    const l = new THREE.Group();
    l.position.set(sx * 0.29, 0.3, z);
    root.add(l);
    add(l, mat, `packer-leg${sx}`, (b) => {
      b.tube([[0, 0, 0], [sx * 0.19, 0.09, 0], [sx * 0.3, -0.29, 0]], 0.032, { color: 0x8a5a10, metal: 0.85, rough: 0.3, rs: 5 });
      b.sphere(0.04, { pos: [sx * 0.19, 0.09, 0], color: 0xffa41f, em: 0.7 });
    });
    legs.push({ l, off: i * 2.1 + (sx > 0 ? Math.PI : 0), sx });
  }));
  return {
    mats: [mat], height: 1.15, radius: 0.6,
    update(dt, t, s) {
      const a = pulse(s.attackAge, 0.8);
      hull.position.y = 0.34 + Math.sin(s.phase * 6) * 0.018 + a * 0.06;
      for (const sh of shells) { sh.g.rotation.z = -sh.sx * a * 0.75; sh.g.position.x = sh.sx * a * 0.08; }
      emitter.rotation.y = t * 2.4 + a * 8;
      emitter.position.y = 0.42 + a * 0.3;
      emitter.scale.setScalar(1 + a * 0.45);
      for (const g of legs) {
        g.l.rotation.y = s.moving ? Math.sin(s.phase * 7 + g.off) * 0.38 : 0;
        g.l.rotation.z = s.moving ? Math.max(0, Math.cos(s.phase * 7 + g.off)) * 0.3 * g.sx : 0;
      }
    },
  };
}
