// Six defender towers. Friendly palette: ceramic white, deep blue, teal light.
// Each model exposes update(dt, t, s) where s describes what the tower is doing.
import * as THREE from 'three';
import { Builder, hexOutline } from './geo.js';
import { makeUber, makeGlow, makeHexShield, clock } from './materials.js';

const C = {
  white: 0xdfe8f6, steel: 0x8296b8, dark: 0x1b2540, blue: 0x2d63e0, teal: 0x25f5c8, sky: 0x55c8ff,
  gold: 0xffc247, amber: 0xff9b1f, red: 0xff3b55, black: 0x0a0f1e,
};

const ease = (x) => (x < 0 ? 0 : x > 1 ? 1 : x * x * (3 - 2 * x));
const pulse = (age, dur) => (age >= 0 && age < dur ? Math.sin((age / dur) * Math.PI) : 0);

export function towerMaterial() {
  return makeUber({ rim: 0x3df5d0, rimPower: 0.5, emBoost: 2.1, grime: 0.1 });
}

export function createTower(type, level, branch, ctx) {
  const mat = towerMaterial();
  const group = new THREE.Group();
  const make = { firewall, honeypot, gate, interceptor, sandbox, repair }[type];
  const model = make(group, mat, level, branch, ctx);
  group.traverse((o) => { if (o.isMesh && o.material === mat) { o.castShadow = true; o.receiveShadow = true; } });
  return { group, mat, ...model };
}

const mesh = (b, mat) => b.mesh(mat);
function part(parent, mat, fn, pos) {
  const b = new Builder();
  fn(b);
  const m = mesh(b, mat);
  if (pos) m.position.set(...pos);
  parent.add(m);
  return m;
}

// ------------------------------------------------------------------ firewall
function firewall(root, mat, level, branch, ctx) {
  if (ctx.onNode) return firewallNode(root, mat, level, ctx);
  const l2 = level >= 2;
  part(root, mat, (b) => {
    b.prism(0.9, 0.09, 8, { pos: [0, 0.045, 0], rot: [0, Math.PI / 8, 0], color: C.dark, metal: 0.85, rough: 0.35 });
    b.torus(0.78, 0.02, { pos: [0, 0.095, 0], rot: [Math.PI / 2, 0, 0], color: C.teal, em: 0.9, rs: 8, ts: 4 });
    for (const sx of [-1, 1]) {
      // brick pylons
      b.rbox(0.42, 0.12, 0.6, 0.03, { pos: [sx * 0.7, 0.14, 0], color: C.steel, metal: 0.8, rough: 0.3 });
      const courses = l2 ? 5 : 4;
      for (let k = 0; k < courses; k++) {
        const y = 0.29 + k * 0.19;
        b.rbox(0.3, 0.17, 0.44, 0.035, { pos: [sx * 0.7 + (k % 2 ? 0.015 : -0.015), y, 0], color: k % 2 ? C.white : 0xbccbe6, metal: 0.45, rough: 0.35 });
        b.box(0.31, 0.014, 0.4, { pos: [sx * 0.7, y + 0.092, 0], color: C.blue, em: 0.7 });
      }
      const top = 0.29 + courses * 0.19;
      b.cyl(0.1, 0.16, 0.14, 8, { pos: [sx * 0.7, top, 0], color: C.dark, metal: 0.9, rough: 0.3 });
      b.sphere(0.085, { pos: [sx * 0.7, top + 0.11, 0], color: C.teal, em: 1.5 });
      b.box(0.05, top - 0.3, 0.05, { pos: [sx * 0.7, top / 2 + 0.06, 0.24], color: C.teal, em: 0.8 });
      if (l2) {
        b.rbox(0.16, 1.55, 0.2, 0.04, { pos: [sx * 0.9, 0.82, -0.2], color: C.white, metal: 0.5, rough: 0.3 });
        for (const y of [0.55, 1.0, 1.45]) b.box(0.19, 0.06, 0.23, { pos: [sx * 0.9, y, -0.2], color: C.gold, metal: 0.95, rough: 0.25 });
        b.cone(0.09, 0.3, 6, { pos: [sx * 0.9, 1.75, -0.2], color: C.amber, em: 1.3 });
        b.tube([[sx * 0.9, 1.2, -0.2], [sx * 0.8, 1.3, -0.05], [sx * 0.7, 1.15, 0]], 0.028, { color: C.dark, metal: 0.6 });
      }
    }
  });
  const wall = new THREE.Group();
  root.add(wall);
  const bricks = [];
  const rows = l2 ? 3 : 2;
  for (let r = 0; r < rows; r++) {
    const n = r % 2 ? 2 : 3;
    for (let i = 0; i < n; i++) {
      const w = 0.34;
      const x = (i - (n - 1) / 2) * 0.37;
      const m = part(wall, mat, (b) => {
        b.rbox(w, 0.17, 0.22, 0.03, { color: (r + i) % 2 ? C.white : 0xaebfe0, metal: 0.45, rough: 0.32 });
        b.box(w * 0.7, 0.03, 0.012, { pos: [0, 0, 0.116], color: r === rows - 1 ? C.amber : C.teal, em: 1.0 });
        if (l2 && r === rows - 1) b.cone(0.045, 0.14, 4, { pos: [0, 0.15, 0], color: C.gold, metal: 0.95, rough: 0.25 });
      }, [x, 0.19 + r * 0.18, 0.3]);
      m.userData = { x, y: 0.19 + r * 0.18, z: 0.3, seed: r * 7 + i * 3 };
      bricks.push(m);
    }
  }
  const shield = new THREE.Mesh(new THREE.PlaneGeometry(1.16, l2 ? 1.2 : 0.98), makeHexShield(C.teal, { opacity: 0.55, scale: 7, fill: 0.03, planar: true }));
  shield.position.set(0, l2 ? 0.82 : 0.68, 0.05);
  root.add(shield);
  let shield2 = null;
  if (l2) {
    shield2 = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.7), makeHexShield(C.amber, { opacity: 0.45, scale: 8, fill: 0.02, planar: true }));
    shield2.position.set(0, 1.25, -0.2);
    root.add(shield2);
  }
  const core = part(root, mat, (b) => {
    b.octa(0.16, { color: C.amber, em: 1.5, scale: [1, 1.5, 1] });
    for (let i = 0; i < 3; i++) b.octa(0.06, { pos: [Math.cos(i * 2.1) * 0.22, -0.05, Math.sin(i * 2.1) * 0.22], color: C.gold, em: 1.3 });
  }, [0, l2 ? 1.72 : 1.42, 0]);
  return {
    height: l2 ? 2.1 : 1.7,
    muzzle: () => new THREE.Vector3(0, 0.7, 0.35),
    update(dt, t, s) {
      const a = pulse(s.attackAge, 0.28), h = pulse(s.hitAge, 0.25);
      core.rotation.y = t * 1.6;
      core.position.y = (l2 ? 1.72 : 1.42) + Math.sin(t * 2.2) * 0.05 + a * 0.12;
      wall.position.z = a * 0.17 - h * 0.08;
      shield.position.z = 0.05 + a * 0.24;
      shield.material.uniforms.uHit.value = Math.max(a, h) * 0.55;
      if (shield2) shield2.material.uniforms.uHit.value = h * 0.5;
      const wreck = Math.max(0, 0.65 - s.hp) / 0.65;
      for (const m of bricks) {
        const { x, y, z, seed } = m.userData;
        const j = Math.sin(seed * 12.9) * wreck;
        m.position.set(x + j * 0.08 + (h ? Math.sin(t * 70 + seed) * 0.02 : 0), y - Math.abs(j) * 0.05, z + Math.cos(seed * 3.1) * wreck * 0.09);
        m.rotation.set(j * 0.25, j * 0.5, j * 0.2);
      }
    },
  };
}

function firewallNode(root, mat, level, ctx) {
  const l2 = level >= 2;
  const petals = [];
  part(root, mat, (b) => {
    b.cyl(0.66, 0.78, 0.16, 8, { pos: [0, 0.2, 0], color: C.dark, metal: 0.85, rough: 0.32 });
    b.torus(0.68, 0.028, { pos: [0, 0.29, 0], rot: [Math.PI / 2, 0, 0], color: C.teal, em: 1.1, rs: 8 });
    // central brick tower
    const courses = l2 ? 5 : 4;
    for (let k = 0; k < courses; k++) {
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + (k % 2) * 0.78;
        b.rbox(0.3, 0.17, 0.16, 0.03, { pos: [Math.sin(a) * 0.2, 0.39 + k * 0.19, Math.cos(a) * 0.2], rot: [0, a, 0], color: (k + i) % 2 ? C.white : 0xaebfe0, metal: 0.45, rough: 0.32 });
      }
      b.cyl(0.19, 0.19, 0.02, 12, { pos: [0, 0.39 + k * 0.19 + 0.095, 0], color: C.blue, em: 0.9 });
    }
  });
  // wall segments facing every connected road
  for (const [dx, dz] of ctx.roadDirs) {
    const g = new THREE.Group();
    g.rotation.y = Math.atan2(dx, dz);
    root.add(g);
    const seg = part(g, mat, (b) => {
      for (let r = 0; r < (l2 ? 3 : 2); r++) {
        const n = r % 2 ? 3 : 4;
        for (let i = 0; i < n; i++) b.rbox(0.29, 0.17, 0.18, 0.03, { pos: [(i - (n - 1) / 2) * 0.31, 0.11 + r * 0.19, 0], color: (r + i) % 2 ? C.white : 0x9fb3d8, metal: 0.5, rough: 0.32 });
      }
      b.box(1.2, 0.03, 0.02, { pos: [0, 0.11, 0.1], color: C.teal, em: 1.2 });
      for (const sx of [-0.68, 0.68]) {
        b.cyl(0.07, 0.11, l2 ? 0.86 : 0.66, 8, { pos: [sx, l2 ? 0.43 : 0.33, 0], color: C.white, metal: 0.6, rough: 0.3 });
        b.sphere(0.075, { pos: [sx, l2 ? 0.92 : 0.72, 0], color: l2 ? C.amber : C.teal, em: 1.6 });
      }
    }, [0, 0.03, 0.8]);
    petals.push(seg);
  }
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1.06, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2), makeHexShield(l2 ? C.amber : C.teal, { opacity: 0.38, scale: 6, fill: 0.02 }));
  dome.position.y = 0.1;
  root.add(dome);
  const core = part(root, mat, (b) => {
    b.octa(0.2, { color: C.amber, em: 1.6, scale: [1, 1.45, 1] });
    b.torus(0.3, 0.025, { rot: [Math.PI / 2, 0, 0], color: C.gold, em: 0.8, rs: 24 });
    if (l2) b.torus(0.4, 0.02, { rot: [1.1, 0, 0], color: C.gold, em: 0.8, rs: 30 });
  }, [0, l2 ? 1.68 : 1.46, 0]);
  return {
    height: 1.9,
    muzzle: () => new THREE.Vector3(0, 0.9, 0),
    update(dt, t, s) {
      const a = pulse(s.attackAge, 0.3), h = pulse(s.hitAge, 0.25);
      const close = ease(s.age / 0.55);
      for (const p of petals) {
        p.position.y = 0.03 - (1 - close) * 0.75;
        p.position.z = 0.8 + a * 0.14 - h * 0.07;
      }
      core.rotation.y = t * 1.8;
      core.position.y = (l2 ? 1.68 : 1.46) + Math.sin(t * 2.4) * 0.05;
      dome.scale.setScalar(close * (1 + h * 0.05 + a * 0.04));
      dome.material.uniforms.uHit.value = Math.max(a * 0.5, h * 0.7);
      dome.material.uniforms.uOpacity.value = 0.22 + 0.28 * s.hp;
    },
  };
}

// ------------------------------------------------------------------ honeypot
function honeypot(root, mat, level, branch) {
  const big = level >= 2;
  part(root, mat, (b) => {
    b.prism(0.8, 0.08, 6, { pos: [0, 0.04, 0], color: C.dark, metal: 0.85, rough: 0.35 });
    b.torus(0.7, 0.022, { pos: [0, 0.085, 0], rot: [Math.PI / 2, 0, 0], color: C.gold, em: 1.0, rs: 6, ts: 4 });
    // honeycomb skirt
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      const h = 0.14 + ((i * 7) % 3) * 0.08;
      b.prism(0.14, h, 6, { pos: [Math.cos(a) * 0.56, 0.08 + h / 2, Math.sin(a) * 0.56], color: C.white, metal: 0.55, rough: 0.32 });
      b.prism(0.098, 0.03, 6, { pos: [Math.cos(a) * 0.56, 0.09 + h, Math.sin(a) * 0.56], color: C.amber, em: i % 2 ? 1.3 : 0.6 });
    }
    b.lathe([[0.001, 0.1], [0.3, 0.12], [0.45, 0.3], [0.47, 0.52], [0.38, 0.74], [0.25, 0.83], [0.31, 0.93], [0.27, 0.97], [0.22, 0.92], [0.001, 0.9]], 24, { color: C.gold, metal: 0.9, rough: 0.26 });
    b.torus(0.47, 0.03, { pos: [0, 0.45, 0], rot: [Math.PI / 2, 0, 0], color: C.white, metal: 0.7, rs: 32 });
    b.cyl(0.21, 0.21, 0.03, 20, { pos: [0, 0.905, 0], color: C.amber, em: 1.1 });
    // fake login terminal on the front
    b.rbox(0.5, 0.34, 0.06, 0.02, { pos: [0, 0.52, 0.52], rot: [-0.2, 0, 0], color: C.white, metal: 0.5 });
    b.box(0.43, 0.27, 0.012, { pos: [0, 0.525, 0.553], rot: [-0.2, 0, 0], color: C.black, rough: 0.2 });
    for (let k = 0; k < 3; k++) b.box(k === 2 ? 0.1 : 0.26 - k * 0.06, 0.028, 0.008, { pos: [-0.06 - (k === 2 ? 0.08 : 0), 0.6 - k * 0.075, 0.578 - k * 0.015], rot: [-0.2, 0, 0], color: k === 2 ? C.gold : C.teal, em: 1.5 });
    // drips
    for (let i = 0; i < 5; i++) {
      const a = i * 1.35 + 0.7;
      b.sphere(0.04, { pos: [Math.cos(a) * 0.3, 0.8 - (i % 3) * 0.07, Math.sin(a) * 0.3], scale: [1, 2.1, 1], color: C.amber, em: 1.2 });
    }
  });
  const lid = part(root, mat, (b) => {
    b.cyl(0.14, 0.3, 0.12, 6, { color: C.white, metal: 0.65, rough: 0.28 });
    b.sphere(0.07, { pos: [0, 0.11, 0], color: C.gold, em: 1.1 });
    b.cyl(0.014, 0.014, 0.26, 6, { pos: [0, 0.22, 0], color: C.steel, metal: 0.9 });
    b.sphere(0.045, { pos: [0, 0.37, 0], color: C.amber, em: 2 });
  }, [0, 1.12, 0]);
  const rings = [0, 1].map(() => {
    const m = new THREE.Mesh(new THREE.TorusGeometry(1, 0.018, 4, 6), makeGlow(C.gold, { opacity: 0.6 }));
    m.rotation.x = Math.PI / 2;
    m.position.y = 1.45;
    root.add(m);
    return m;
  });
  const extras = [];
  if (big && branch === 'honeynet') {
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.52;
      const sat = part(root, mat, (b) => {
        b.lathe([[0.001, 0], [0.12, 0.02], [0.18, 0.13], [0.14, 0.26], [0.08, 0.3], [0.001, 0.29]], 14, { color: C.gold, metal: 0.9, rough: 0.28 });
        b.cyl(0.08, 0.08, 0.02, 10, { pos: [0, 0.3, 0], color: C.amber, em: 1.8 });
      }, [Math.cos(a) * 0.78, 0.95, Math.sin(a) * 0.78]);
      sat.userData = { a };
      extras.push(sat);
    }
    const net = new Builder();
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.52, a2 = a + (Math.PI * 2) / 3;
      net.tube([[0, 1.0, 0], [Math.cos(a) * 0.45, 0.85, Math.sin(a) * 0.45], [Math.cos(a) * 0.78, 1.1, Math.sin(a) * 0.78]], 0.012, { color: C.gold, em: 1.1, rs: 4 });
      net.tube([[Math.cos(a) * 0.78, 1.1, Math.sin(a) * 0.78], [Math.cos(a + 1.05) * 0.56, 0.88, Math.sin(a + 1.05) * 0.56], [Math.cos(a2) * 0.78, 1.1, Math.sin(a2) * 0.78]], 0.012, { color: C.gold, em: 1.1, rs: 4 });
    }
    root.add(net.mesh(mat));
  }
  let eye = null;
  if (big && branch === 'token') {
    eye = part(root, mat, (b) => {
      b.torus(0.26, 0.03, { color: C.red, em: 1.2, rs: 32 });
      b.torus(0.15, 0.022, { color: C.white, metal: 0.5, rs: 24 });
      b.sphere(0.075, { color: C.red, em: 2 });
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2;
        b.box(0.16, 0.03, 0.03, { pos: [Math.cos(a) * 0.34, Math.sin(a) * 0.34, 0], rot: [0, 0, a], color: C.gold, em: 1.0 });
      }
    }, [0, 1.78, 0]);
    part(root, mat, (b) => {
      for (const sx of [-1, 1]) {
        b.tube([[sx * 0.4, 0.5, 0], [sx * 0.66, 1.0, 0], [sx * 0.4, 1.55, 0]], 0.035, { color: C.white, metal: 0.7 });
        b.sphere(0.06, { pos: [sx * 0.4, 1.55, 0], color: C.red, em: 1.6 });
      }
    });
  }
  return {
    height: big ? 2.1 : 1.7,
    muzzle: () => new THREE.Vector3(0, 0.95, 0),
    update(dt, t, s) {
      const h = pulse(s.hitAge, 0.3), a = pulse(s.attackAge, 0.3), sk = pulse(s.skillAge, 0.9);
      root.children[0].rotation.z = h * Math.sin(t * 45) * 0.06;
      lid.position.y = 1.12 + Math.sin(t * 2.6) * 0.04 + sk * 0.55 + a * 0.14;
      lid.rotation.y = t * 0.8 + sk * 6;
      lid.rotation.z = h * 0.2;
      rings.forEach((r, i) => {
        const u = (t * 0.55 + i * 0.5) % 1;
        r.scale.setScalar(0.15 + u * (big && branch === 'honeynet' ? 1.55 : 1.05));
        r.material.opacity = (1 - u) * 0.6 * (s.encrypted ? 0.2 : 1);
        r.position.y = 1.35 - u * 0.5;
      });
      extras.forEach((m, i) => { m.position.y = 0.95 + Math.sin(t * 2 + i * 2) * 0.07; m.rotation.y = t; });
      if (eye) { eye.rotation.y = t * 1.4; eye.position.y = 1.78 + Math.sin(t * 2) * 0.05; eye.scale.setScalar(1 + sk * 0.4); }
    },
  };
}

// ------------------------------------------------------------------ air gate
function gate(root, mat, level, branch, ctx) {
  const l2 = level >= 2;
  part(root, mat, (b) => {
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      b.rbox(0.34, l2 ? 1.34 : 1.12, 0.34, 0.06, { pos: [sx * 0.74, (l2 ? 0.67 : 0.56) + 0.05, sz * 0.74], color: C.white, metal: 0.55, rough: 0.32 });
      b.rbox(0.4, 0.16, 0.4, 0.04, { pos: [sx * 0.74, 0.14, sz * 0.74], color: C.dark, metal: 0.85, rough: 0.35 });
      for (let k = 0; k < 3; k++) b.box(0.355, 0.07, 0.355, { pos: [sx * 0.74, 0.34 + k * 0.17, sz * 0.74], color: k % 2 ? C.black : C.gold, rough: 0.6 });
      b.cyl(0.075, 0.075, 0.09, 8, { pos: [sx * 0.74, l2 ? 1.48 : 1.22, sz * 0.74], color: C.red, em: 1.5 });
      if (l2) {
        b.box(0.13, 1.0, 0.13, { pos: [sx * 0.93, 0.5, sz * 0.93], rot: [sz * 0.34, 0, -sx * 0.34], color: C.steel, metal: 0.9, rough: 0.28 });
        b.box(0.38, 0.07, 0.38, { pos: [sx * 0.74, 1.38, sz * 0.74], color: C.gold, metal: 0.95, rough: 0.22 });
      }
    }
    // crossed overhead beams carrying the lock
    for (const r of [Math.PI / 4, -Math.PI / 4]) b.rbox(2.0, 0.12, 0.16, 0.03, { pos: [0, l2 ? 1.34 : 1.12, 0], rot: [0, r, 0], color: C.steel, metal: 0.85, rough: 0.3 });
    b.cyl(0.34, 0.4, 0.16, 20, { pos: [0, l2 ? 1.44 : 1.22, 0], color: C.dark, metal: 0.9, rough: 0.3 });
  });
  const wheel = part(root, mat, (b) => {
    b.torus(0.27, 0.042, { rot: [Math.PI / 2, 0, 0], color: l2 ? C.gold : C.white, metal: 0.9, rough: 0.22, rs: 28 });
    for (let i = 0; i < 3; i++) b.box(0.54, 0.045, 0.055, { rot: [0, (i * Math.PI) / 3, 0], color: C.white, metal: 0.85, rough: 0.25 });
    b.cyl(0.08, 0.08, 0.1, 12, { color: C.red, em: 1.6 });
  }, [0, l2 ? 1.56 : 1.34, 0]);
  const doors = [];
  for (const [dx, dz] of ctx.roadDirs) {
    const g = new THREE.Group();
    g.rotation.y = Math.atan2(dx, dz);
    root.add(g);
    for (const side of [-1, 1]) {
      const d = part(g, mat, (b) => {
        const h = l2 ? 0.98 : 0.82;
        b.rbox(0.55, h, l2 ? 0.2 : 0.14, 0.03, { color: l2 ? 0x9db0d4 : C.steel, metal: 0.85, rough: 0.32 });
        b.box(0.45, h - 0.18, 0.02, { pos: [0, 0, l2 ? 0.105 : 0.075], color: C.dark, metal: 0.8, rough: 0.4 });
        for (let k = -2; k <= 2; k++) b.box(0.07, 0.34, 0.014, { pos: [k * 0.11, -h * 0.16, l2 ? 0.12 : 0.09], rot: [0, 0, 0.55], color: C.gold, em: 0.3 });
        b.box(0.34, 0.045, 0.014, { pos: [0, h * 0.24, l2 ? 0.12 : 0.09], color: C.red, em: 1.6 });
        b.box(0.03, h, l2 ? 0.22 : 0.16, { pos: [-side * 0.27, 0, 0], color: C.teal, em: 0.9 });
      }, [side * 0.27, 0.55, 0.77]);
      d.userData = { side };
      doors.push(d);
    }
  }
  return {
    height: l2 ? 1.85 : 1.6,
    muzzle: () => new THREE.Vector3(0, 1, 0),
    update(dt, t, s) {
      const h = pulse(s.hitAge, 0.28);
      const close = ease(s.age / 0.6);
      wheel.rotation.y = (1 - close) * 7 + (s.wreck ? t * 9 : 0);
      for (const d of doors) {
        const { side } = d.userData;
        const gap = (1 - close) * 0.34 + (s.wreck ? 0.1 + Math.sin(t * 30) * 0.015 : 0);
        d.position.x = side * (0.27 + gap);
        d.position.z = 0.77 - h * 0.06;
        d.rotation.z = s.wreck ? side * 0.14 : h * side * Math.sin(t * 60) * 0.025;
        d.rotation.x = Math.max(0, 0.55 - s.hp) * 0.25 * side;
      }
    },
  };
}

// ------------------------------------------------------------------ interceptor
function interceptor(root, mat, level, branch) {
  part(root, mat, (b) => {
    b.prism(0.62, 0.14, 8, { pos: [0, 0.07, 0], rot: [0, Math.PI / 8, 0], color: C.dark, metal: 0.85, rough: 0.32 });
    b.cyl(0.26, 0.38, 0.42, 12, { pos: [0, 0.34, 0], color: C.white, metal: 0.5, rough: 0.3 });
    for (let i = 0; i < 6; i++) b.box(0.05, 0.3, 0.74, { pos: [0, 0.3, 0], rot: [0, (i * Math.PI) / 6, 0], color: C.steel, metal: 0.9, rough: 0.3 });
    b.cyl(0.3, 0.3, 0.07, 16, { pos: [0, 0.58, 0], color: C.blue, em: 0.75 });
  });
  const yaw = new THREE.Group();
  yaw.position.y = 0.62;
  root.add(yaw);
  const pierce = branch === 'pierce', suppress = branch === 'suppress';
  part(yaw, mat, (b) => {
    b.cyl(0.27, 0.3, 0.12, 14, { pos: [0, 0.06, 0], color: C.dark, metal: 0.9, rough: 0.3 });
    for (const sx of [-1, 1]) {
      b.rbox(0.12, 0.52, 0.34, 0.04, { pos: [sx * 0.27, 0.36, 0], color: C.white, metal: 0.5, rough: 0.28 });
      b.cyl(0.09, 0.09, 0.05, 12, { pos: [sx * 0.34, 0.46, 0], rot: [0, 0, Math.PI / 2], color: C.sky, em: 1.2 });
    }
    // targeting sensor
    b.rbox(0.18, 0.15, 0.24, 0.03, { pos: [0.4, 0.7, 0.04], color: C.steel, metal: 0.85, rough: 0.3 });
    b.cyl(0.055, 0.055, 0.04, 12, { pos: [0.4, 0.7, 0.18], rot: [Math.PI / 2, 0, 0], color: C.red, em: 1.8 });
  });
  const barrel = new THREE.Group();
  barrel.position.y = 0.46;
  yaw.add(barrel);
  part(barrel, mat, (b) => {
    if (pierce) {
      b.rbox(0.34, 0.3, 0.6, 0.05, { pos: [0, 0, -0.06], color: C.white, metal: 0.55, rough: 0.25 });
      for (const sx of [-1, 1]) {
        b.box(0.07, 0.13, 1.45, { pos: [sx * 0.12, 0, 0.82], color: C.steel, metal: 0.95, rough: 0.2 });
        b.box(0.016, 0.04, 1.3, { pos: [sx * 0.072, 0, 0.85], color: C.sky, em: 1.7 });
        for (let k = 0; k < 4; k++) b.cyl(0.06, 0.06, 0.13, 10, { pos: [sx * 0.22, -0.02, -0.1 + k * 0.17], color: C.gold, metal: 0.9, rough: 0.25 });
      }
      for (let k = 0; k < 4; k++) b.torus(0.2, 0.028, { pos: [0, 0, 0.42 + k * 0.32], color: C.dark, metal: 0.9, rs: 18 });
      b.torus(0.16, 0.022, { pos: [0, 0, 1.55], color: C.sky, em: 1.8, rs: 20 });
    } else if (suppress) {
      b.cyl(0.24, 0.24, 0.44, 16, { pos: [0, 0, -0.02], rot: [Math.PI / 2, 0, 0], color: C.white, metal: 0.55, rough: 0.28 });
      b.cyl(0.26, 0.26, 0.07, 16, { pos: [0, 0, 0.22], rot: [Math.PI / 2, 0, 0], color: C.blue, em: 0.7 });
      for (const sx of [-1, 1]) {
        b.box(0.4, 0.04, 0.26, { pos: [sx * 0.52, 0.04, -0.14], rot: [0, sx * 0.35, sx * 0.15], color: C.steel, metal: 0.85, rough: 0.3 });
        for (let k = 0; k < 3; k++) b.box(0.3, 0.015, 0.025, { pos: [sx * 0.52, 0.068, -0.22 + k * 0.08], rot: [0, sx * 0.35, sx * 0.15], color: C.gold, em: 1.1 });
      }
    } else {
      b.rbox(0.3, 0.26, 0.56, 0.06, { pos: [0, 0, 0.0], color: C.white, metal: 0.55, rough: 0.26 });
      b.cyl(0.065, 0.085, 0.86, 12, { pos: [0, 0.01, 0.62], rot: [Math.PI / 2, 0, 0], color: C.steel, metal: 0.95, rough: 0.22 });
      for (let k = 0; k < 3; k++) b.torus(0.11, 0.028, { pos: [0, 0.01, 0.38 + k * 0.2], color: C.blue, em: 0.55 + k * 0.3, rs: 18 });
      b.torus(0.085, 0.022, { pos: [0, 0.01, 1.07], color: C.sky, em: 1.7, rs: 18 });
      b.box(0.05, 0.11, 0.42, { pos: [0, 0.17, -0.02], color: C.blue, em: 0.5 });
      if (level >= 2) b.torus(0.2, 0.02, { pos: [0, 0, 0.3], color: C.gold, metal: 0.95, rs: 20 });
    }
  });
  let spinner = null;
  if (suppress) {
    spinner = part(barrel, mat, (b) => {
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        b.cyl(0.038, 0.038, 0.72, 8, { pos: [Math.cos(a) * 0.13, Math.sin(a) * 0.13, 0.55], rot: [Math.PI / 2, 0, 0], color: C.steel, metal: 0.95, rough: 0.22 });
        b.cyl(0.044, 0.044, 0.05, 8, { pos: [Math.cos(a) * 0.13, Math.sin(a) * 0.13, 0.92], rot: [Math.PI / 2, 0, 0], color: C.gold, em: 1.3 });
      }
      for (const z of [0.42, 0.74]) b.torus(0.17, 0.022, { pos: [0, 0, z], color: C.dark, metal: 0.9, rs: 20 });
    });
  }
  const dish = part(yaw, mat, (b) => {
    b.cyl(pierce ? 0.2 : suppress ? 0.34 : 0.22, 0.07, 0.07, 20, { rot: [-Math.PI / 2.4, 0, 0], color: C.white, metal: 0.55, rough: 0.3 });
    b.cyl(0.012, 0.012, 0.2, 6, { pos: [0, 0.05, -0.09], rot: [-Math.PI / 2.4, 0, 0], color: C.sky, em: 1.2 });
    b.sphere(0.03, { pos: [0, 0.075, -0.19], color: C.sky, em: 2 });
  }, [-0.02, 0.86, -0.3]);
  const charge = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 8), makeGlow(C.sky, { opacity: 0.8 }));
  charge.position.set(0, 0.46, pierce ? 1.6 : 1.12);
  yaw.add(charge);
  let lastAttack = 0;
  return {
    height: 1.75,
    yaw,
    muzzle() {
      const v = new THREE.Vector3(0, 0, pierce ? 1.6 : suppress ? 0.98 : 1.1);
      return barrel.localToWorld(v);
    },
    update(dt, t, s) {
      // turn toward the current target but never past the covered sector
      let want = 0;
      if (s.aim != null && !s.encrypted) {
        let d = s.aim - s.facing;
        d = Math.atan2(Math.sin(d), Math.cos(d));
        want = THREE.MathUtils.clamp(d, -1.25, 1.25);
      } else want = Math.sin(t * 0.7 + s.id) * 0.22;
      yaw.rotation.y += (want - yaw.rotation.y) * Math.min(1, dt * 11);
      const kick = s.attackAge >= 0 && s.attackAge < 0.3 ? Math.max(0, 1 - s.attackAge / (suppress ? 0.1 : 0.3)) : 0;
      barrel.position.z = -kick * (pierce ? 0.2 : suppress ? 0.04 : 0.13);
      barrel.rotation.x = -kick * (pierce ? 0.1 : 0.03) + (s.encrypted ? 0.28 : 0);
      if (s.attackAge < 0.5) lastAttack = 0.6;
      lastAttack = Math.max(0, lastAttack - dt);
      if (spinner) spinner.rotation.z += dt * (lastAttack > 0 ? 28 : 1.5);
      dish.rotation.y = t * (suppress ? 2.6 : 1.1);
      const ready = pierce ? THREE.MathUtils.clamp(1 - s.cooldown, 0, 1) : 0;
      charge.scale.setScalar(Math.max(0.001, pierce ? ready * ready * (s.aim != null ? 1.2 : 0.6) : kick * 1.6));
      charge.material.opacity = 0.75;
    },
  };
}

// ------------------------------------------------------------------ sandbox
function sandbox(root, mat, level) {
  const l2 = level >= 2;
  const half = l2 ? 0.6 : 0.5;
  part(root, mat, (b) => {
    b.rbox(1.42, 0.14, 1.42, 0.05, { pos: [0, 0.07, 0], color: C.dark, metal: 0.85, rough: 0.32 });
    b.cyl(0.52, 0.6, 0.1, 24, { pos: [0, 0.19, 0], color: C.white, metal: 0.55, rough: 0.3 });
    b.torus(0.4, 0.028, { pos: [0, 0.245, 0], rot: [Math.PI / 2, 0, 0], color: 0xb27dff, em: 1.4, rs: 32 });
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      b.rbox(0.14, half * 2 + 0.14, 0.14, 0.03, { pos: [sx * (half + 0.03), 0.2 + half, sz * (half + 0.03)], color: C.white, metal: 0.55, rough: 0.28 });
      b.rbox(0.22, 0.12, 0.22, 0.03, { pos: [sx * (half + 0.03), 0.27 + half * 2, sz * (half + 0.03)], color: l2 ? C.gold : C.blue, metal: 0.9, rough: 0.25, em: l2 ? 0.15 : 0.3 });
      b.sphere(0.04, { pos: [sx * (half + 0.03), 0.36 + half * 2, sz * (half + 0.03)], color: 0xb27dff, em: 2 });
    }
    for (const s of [-1, 1]) {
      b.box(half * 2, 0.05, 0.05, { pos: [0, 0.25 + half * 2, s * (half + 0.03)], color: C.steel, metal: 0.9 });
      b.box(0.05, 0.05, half * 2, { pos: [s * (half + 0.03), 0.25 + half * 2, 0], color: C.steel, metal: 0.9 });
    }
    for (let i = -2; i <= 2; i++) b.box(0.06, 0.02, 0.2, { pos: [i * 0.14, 0.145, 0.62], color: 0xb27dff, em: 0.9 });
  });
  const glass = new THREE.Mesh(new THREE.BoxGeometry(half * 2, half * 2, half * 2), new THREE.ShaderMaterial({
    uniforms: { uTime: clock, uFlash: { value: 0 }, uHalf: { value: half } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: `varying vec3 vP; varying vec3 vN; varying vec3 vV; void main(){ vP = position; vN = normalize(normalMatrix*normal); vec4 mv = modelViewMatrix*vec4(position,1.0); vV = -mv.xyz; gl_Position = projectionMatrix*mv; }`,
    fragmentShader: `uniform float uTime, uFlash, uHalf; varying vec3 vP; varying vec3 vN; varying vec3 vV;
      void main(){
        vec3 a = abs(vP)/uHalf;
        float edge = smoothstep(0.9, 1.0, min(max(a.x,a.y), max(min(a.x,a.y), a.z)));
        float scan = smoothstep(0.05, 0.0, abs(fract((vP.y/uHalf)*0.5 - uTime*0.45) - 0.5));
        float fres = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.0);
        float al = 0.015 + edge*0.34 + scan*0.1 + fres*0.08 + uFlash*0.22;
        gl_FragColor = vec4(mix(vec3(0.45,0.3,1.0), vec3(0.3,0.95,1.0), scan + uFlash) * 0.85, al);
      }`,
  }));
  glass.position.y = 0.24 + half;
  root.add(glass);
  const core = part(root, mat, (b) => {
    b.ico(l2 ? 0.25 : 0.21, 0, { color: 0xc99aff, em: 1.35, metal: 0.3, rough: 0.3 });
    for (let i = 0; i < 6; i++) {
      const d = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]][i];
      b.box(0.06, 0.06, 0.06, { pos: [d[0] * 0.33, d[1] * 0.33, d[2] * 0.33], color: C.white, metal: 0.7, rough: 0.3 });
    }
  }, [0, 0.24 + half, 0]);
  const rings = [];
  const n = l2 ? 3 : 2;
  for (let k = 0; k < n; k++) {
    const r = part(root, mat, (b) => {
      b.torus(0.38 + k * 0.05, 0.018, { color: k === 2 ? C.gold : C.sky, em: 1.3, rs: 40, ts: 5 });
      b.box(0.08, 0.08, 0.05, { pos: [0.38 + k * 0.05, 0, 0], color: C.white, metal: 0.8 });
    }, [0, 0.24 + half, 0]);
    rings.push(r);
  }
  const ground = new THREE.Mesh(new THREE.RingGeometry(0.72, 0.8, 4, 1, Math.PI / 4), makeGlow(0xb27dff, { opacity: 0.6 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = 0.16;
  root.add(ground);
  return {
    height: 0.36 + half * 2 + 0.2,
    muzzle: () => new THREE.Vector3(0, 0.24 + half, 0),
    update(dt, t, s) {
      const a = pulse(s.attackAge, 0.45), h = pulse(s.hitAge, 0.25);
      const spin = s.encrypted ? 0.1 : 1 + a * 7;
      core.rotation.x += dt * 0.9 * spin;
      core.rotation.y += dt * 1.3 * spin;
      core.scale.setScalar(1 + a * 0.55 + Math.sin(t * 3) * 0.04);
      rings.forEach((r, k) => {
        r.rotation.x += dt * (1.1 + k * 0.5) * spin * (k % 2 ? -1 : 1);
        r.rotation.y += dt * (0.6 + k * 0.3) * spin;
        r.scale.setScalar(1 + a * 0.35);
      });
      glass.material.uniforms.uFlash.value = a * 0.6 + h * 0.4;
      ground.scale.setScalar(1 + a * 0.6);
      ground.material.opacity = 0.35 + a * 0.6;
    },
  };
}

// ------------------------------------------------------------------ repair daemon
function repair(root, mat, level) {
  const l2 = level >= 2;
  part(root, mat, (b) => {
    b.cyl(0.6, 0.68, 0.12, 24, { pos: [0, 0.06, 0], color: C.dark, metal: 0.85, rough: 0.32 });
    b.torus(0.45, 0.03, { pos: [0, 0.13, 0], rot: [Math.PI / 2, 0, 0], color: C.teal, em: 1.3, rs: 32 });
    b.cyl(0.2, 0.3, 0.18, 12, { pos: [0, 0.2, 0], color: C.white, metal: 0.5, rough: 0.3 });
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.3;
      b.tube([[Math.cos(a) * 0.5, 0.1, Math.sin(a) * 0.5], [Math.cos(a) * 0.62, 0.5, Math.sin(a) * 0.62], [Math.cos(a) * 0.38, 0.78, Math.sin(a) * 0.38]], 0.045, { color: C.white, metal: 0.6 });
      b.sphere(0.065, { pos: [Math.cos(a) * 0.38, 0.78, Math.sin(a) * 0.38], color: C.teal, em: 1.5 });
    }
    // medical cross on the floor plate
    for (const [w, d] of [[0.34, 0.1], [0.1, 0.34]]) b.box(w, 0.015, d, { pos: [0, 0.3, 0.0], color: C.teal, em: 1.4 });
  });
  const drone = new THREE.Group();
  drone.position.y = 1.22;
  root.add(drone);
  part(drone, mat, (b) => {
    b.sphere(0.27, { color: C.white, metal: 0.45, rough: 0.22, ws: 24, hs: 18 });
    b.torus(0.272, 0.03, { rot: [Math.PI / 2, 0, 0], color: C.dark, metal: 0.9, rs: 32 });
    b.cyl(0.11, 0.11, 0.05, 20, { pos: [0, 0.06, 0.25], rot: [Math.PI / 2 - 0.2, 0, 0], color: C.dark, metal: 0.8 });
    for (const [w, h] of [[0.15, 0.048], [0.048, 0.15]]) b.box(w, h, 0.02, { pos: [0, 0.065, 0.282], rot: [-0.2, 0, 0], color: C.teal, em: 1.8 });
    b.cone(0.07, 0.2, 8, { pos: [0, -0.33, 0], rot: [Math.PI, 0, 0], color: C.teal, em: 1.0 });
    for (const sx of [-1, 1]) b.box(0.05, 0.2, 0.14, { pos: [sx * 0.29, 0, 0], color: C.blue, em: 0.6 });
  });
  const halo = part(drone, mat, (b) => {
    b.torus(0.26, 0.02, { rot: [Math.PI / 2, 0, 0], color: C.teal, em: 1.6, rs: 36, ts: 5 });
  }, [0, 0.42, 0]);
  const arms = [];
  const n = l2 ? 5 : 3;
  const orbit = new THREE.Group();
  drone.add(orbit);
  for (let i = 0; i < n; i++) {
    const g = new THREE.Group();
    g.rotation.y = (i / n) * Math.PI * 2;
    orbit.add(g);
    const arm = new THREE.Group();
    arm.position.set(0, -0.05, 0.28);
    g.add(arm);
    part(arm, mat, (b) => {
      b.tube([[0, 0, 0], [0, 0.14, 0.2], [0, -0.04, 0.38]], 0.028, { color: C.steel, metal: 0.9 });
      b.sphere(0.045, { pos: [0, 0.14, 0.2], color: C.white, metal: 0.6 });
      b.cone(0.05, 0.14, 8, { pos: [0, -0.08, 0.42], rot: [Math.PI * 0.75, 0, 0], color: l2 && i % 2 ? C.gold : C.teal, em: 1.5 });
    });
    arms.push(arm);
  }
  let mini = null;
  if (l2) {
    mini = part(root, mat, (b) => {
      b.sphere(0.12, { color: C.white, metal: 0.45, rough: 0.22 });
      b.torus(0.16, 0.012, { rot: [Math.PI / 2, 0, 0], color: C.gold, em: 1.3, rs: 24 });
      for (const [w, h] of [[0.08, 0.025], [0.025, 0.08]]) b.box(w, h, 0.012, { pos: [0, 0, 0.122], color: C.teal, em: 1.8 });
    }, [0.7, 1.5, 0]);
  }
  return {
    height: 1.95,
    muzzle: () => new THREE.Vector3(0, 1.22, 0),
    update(dt, t, s) {
      const sk = pulse(s.skillAge, 0.9), h = pulse(s.hitAge, 0.25);
      const working = s.healing && !s.encrypted;
      drone.position.y = 1.22 + Math.sin(t * 2.1 + s.id) * 0.07 - (s.encrypted ? 0.3 : 0) + sk * 0.25;
      drone.rotation.z = h * Math.sin(t * 40) * 0.12 + (s.encrypted ? 0.25 : 0);
      drone.rotation.y = s.healYaw != null ? s.healYaw : Math.sin(t * 0.8) * 0.5;
      orbit.rotation.y += dt * (working ? 3.4 : 0.8) + sk * dt * 9;
      arms.forEach((a, i) => { a.rotation.x = (working ? Math.sin(t * 11 + i * 2) * 0.22 : Math.sin(t * 1.6 + i) * 0.08) - sk * 0.8; });
      halo.rotation.y = t * 2;
      halo.scale.setScalar(1 + sk * 2.6);
      if (mini) { mini.position.set(Math.cos(t * 1.4) * 0.72, 1.5 + Math.sin(t * 3) * 0.08, Math.sin(t * 1.4) * 0.72); mini.rotation.y = -t * 1.4; }
    },
  };
}

// ------------------------------------------------------------------ status dressing
/** Magenta lock cage shown while a tower is encrypted. */
export function makeLockCage() {
  const g = new THREE.Group();
  const mat = makeGlow(0xff3d9a, { opacity: 0.85 });
  for (let i = 0; i < 3; i++) {
    const r = new THREE.Mesh(new THREE.TorusGeometry(0.86, 0.028, 4, 24), mat);
    r.rotation.set(i === 0 ? Math.PI / 2 : 0.5 * i, i * 1.05, 0);
    g.add(r);
  }
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    const link = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.07, 0.07), mat);
    link.position.set(Math.cos(a) * 0.86, 0, Math.sin(a) * 0.86);
    link.rotation.y = -a;
    g.add(link);
  }
  const lock = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.32, 0.14), mat);
  const arc = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.04, 6, 16, Math.PI), mat);
  arc.position.y = 0.16;
  lock.add(body, arc);
  lock.position.y = 1.2;
  g.add(lock);
  g.userData.lock = lock;
  return g;
}

export function hexOutlineShape(r) { return hexOutline(r); }
