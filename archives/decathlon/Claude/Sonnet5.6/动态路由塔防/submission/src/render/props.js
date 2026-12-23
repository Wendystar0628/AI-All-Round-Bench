// Temporary objects: the emergency isolator and the boss-made route hazards.
import * as THREE from 'three';
import { Builder } from './geo.js';
import { makeUber, makeGlow, makeHexShield, clock } from './materials.js';

export function createIsolator(roadDirs) {
  const group = new THREE.Group();
  const mat = makeUber({ rim: 0x6fd8ff, rimPower: 0.6, emBoost: 2.0 });
  const rig = new THREE.Group();
  group.add(rig);
  const b = new Builder();
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    b.cyl(0.08, 0.13, 0.7, 8, { pos: [sx * 0.68, 0.35, sz * 0.68], color: 0xdfe8f6, metal: 0.55, rough: 0.3 });
    b.box(0.22, 0.09, 0.22, { pos: [sx * 0.68, 0.05, sz * 0.68], color: 0x1b2540, metal: 0.85 });
    b.sphere(0.09, { pos: [sx * 0.68, 0.76, sz * 0.68], color: 0x45d6ff, em: 1.8 });
  }
  for (const [dx, dz] of roadDirs) {
    const horiz = dx === 0;
    for (const y of [0.22, 0.5]) b.box(horiz ? 1.36 : 0.05, 0.075, horiz ? 0.05 : 1.36, { pos: [dx * 0.72, y, dz * 0.72], color: 0x45d6ff, em: 1.3 });
    for (let k = -2; k <= 2; k++) b.box(horiz ? 0.1 : 0.06, 0.06, horiz ? 0.06 : 0.1, { pos: [dx * 0.72 + (horiz ? k * 0.26 : 0), 0.36, dz * 0.72 + (horiz ? 0 : k * 0.26)], rot: [0, horiz ? 0 : 0, horiz ? 0.6 : 0], color: 0xffc247, em: 1.0 });
  }
  const frame = b.mesh(mat);
  rig.add(frame);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.96, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), makeHexShield(0x45d6ff, { opacity: 0.4, scale: 6, fill: 0.02 }));
  rig.add(dome);
  const timer = new THREE.Mesh(new THREE.RingGeometry(0.95, 1.07, 48, 1, 0, Math.PI * 2), makeGlow(0x8ae8ff, { opacity: 0.9 }));
  timer.rotation.x = -Math.PI / 2;
  timer.position.y = 0.09;
  group.add(timer);
  let age = 0, lastFrac = 1;
  return {
    group,
    update(dt, t, hp, frac) {
      age += dt;
      const drop = Math.min(1, age / 0.45);
      rig.position.y = (1 - drop) * (1 - drop) * 3.2;
      mat.userData.u.uDissolve.value = drop < 1 ? (1 - drop) * 0.7 : 0;
      dome.material.uniforms.uOpacity.value = 0.18 + 0.3 * hp + (frac < 0.22 ? Math.sin(t * 16) * 0.15 : 0);
      if (Math.abs(frac - lastFrac) > 0.004 || frac === 1) {
        lastFrac = frac;
        timer.geometry.dispose();
        timer.geometry = new THREE.RingGeometry(0.95, 1.07, 48, 1, Math.PI / 2, Math.max(0.02, frac) * Math.PI * 2);
      }
    },
  };
}

export function createHazard(kind, positions) {
  return kind === 'blackhole' ? blackHole(positions) : lockdown(positions);
}

function blackHole(positions) {
  const group = new THREE.Group();
  const discs = [];
  for (const p of positions) {
    const disc = new THREE.Mesh(new THREE.CircleGeometry(1.12, 48), new THREE.ShaderMaterial({
      uniforms: { uTime: clock, uGrow: { value: 0 } }, transparent: true, depthWrite: false,
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
      fragmentShader: /* glsl */`
        uniform float uTime, uGrow; varying vec2 vUv;
        void main(){
          vec2 p = (vUv-0.5)*2.0; float r = length(p)/max(uGrow,0.001), a = atan(p.y,p.x);
          if (r > 1.0) discard;
          float sw = sin(a*3.0 + 10.0*(1.0-r) + uTime*6.0) * 0.5 + 0.5;
          float ring = smoothstep(0.12, 0.0, abs(r - 0.72)) ;
          vec3 col = mix(vec3(0.0), vec3(0.55,0.15,1.0), sw * smoothstep(0.3, 0.9, r)) + vec3(0.4,0.95,1.0)*ring*1.6;
          gl_FragColor = vec4(col, r < 0.35 ? 1.0 : smoothstep(1.0, 0.8, r));
        }`,
    }));
    disc.rotation.x = -Math.PI / 2;
    disc.position.set(p.x, 0.075, p.z);
    group.add(disc);
    const rings = [0, 1, 2].map((i) => {
      const m = new THREE.Mesh(new THREE.TorusGeometry(0.62 + i * 0.16, 0.022, 4, 40, Math.PI * 1.4), makeGlow(i === 1 ? 0x66f0ff : 0xa050ff, { opacity: 0.8 }));
      m.position.set(p.x, 0.25 + i * 0.22, p.z);
      group.add(m);
      return m;
    });
    const shards = [];
    const mat = makeGlow(0xbf8bff, { opacity: 0.9 });
    for (let i = 0; i < 14; i++) {
      const s = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.09, 0.09), mat);
      group.add(s);
      shards.push({ s, a: i * 0.9, p });
    }
    discs.push({ disc, rings, shards, p });
  }
  let age = 0;
  return {
    group,
    update(dt, t, left) {
      age += dt;
      const grow = Math.min(1, age / 0.5) * Math.min(1, left / 0.5);
      for (const d of discs) {
        d.disc.material.uniforms.uGrow.value = grow;
        d.rings.forEach((r, i) => { r.rotation.set(Math.PI / 2 + Math.sin(t * 2 + i) * 0.2, Math.cos(t * 1.7 + i) * 0.2, t * (3 + i)); r.scale.setScalar(grow); });
        d.shards.forEach((q, i) => {
          const u = (t * 0.5 + i / 14) % 1;
          const rad = (1 - u) * 1.2;
          const a = q.a + t * 2 + u * 6;
          q.s.position.set(d.p.x + Math.cos(a) * rad, 0.1 + (1 - u) * 0.9, d.p.z + Math.sin(a) * rad);
          q.s.rotation.set(t * 3 + i, t * 2, 0);
          q.s.scale.setScalar(grow * (1 - u * 0.7));
        });
      }
    },
  };
}

function lockdown(positions) {
  const group = new THREE.Group();
  const mat = makeUber({ rim: 0xff2040, rimPower: 0.8, emBoost: 2.2 });
  const spikes = [];
  for (const p of positions) {
    const b = new Builder();
    for (let i = 0; i < 9; i++) {
      const x = ((i % 3) - 1) * 0.55 + (i % 2) * 0.1, z = (((i / 3) | 0) - 1) * 0.55;
      const h = 0.55 + ((i * 7) % 4) * 0.17;
      b.cone(0.16, h, 4, { pos: [x, h / 2, z], rot: [((i % 3) - 1) * 0.12, i, (((i / 3) | 0) - 1) * 0.12], color: 0x1a0a2a, metal: 0.9, rough: 0.2 });
      b.cone(0.08, h * 0.45, 4, { pos: [x, h * 0.82, z], color: 0xff2040, em: 1.5 });
    }
    for (const r of [0, Math.PI / 2]) {
      for (let k = -4; k <= 4; k++) b.torus(0.1, 0.03, { pos: [Math.cos(r) * k * 0.19, 0.62 - Math.abs(k) * 0.015, Math.sin(r) * k * 0.19], rot: [k % 2 ? Math.PI / 2 : 0, r, 0], color: 0x8a3cff, em: 1.1, rs: 10, ts: 5 });
    }
    const m = b.mesh(mat);
    m.position.set(p.x, 0, p.z);
    group.add(m);
    spikes.push(m);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.96, 1.12, 4, 1, Math.PI / 4), makeGlow(0xff2040, { opacity: 0.8 }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(p.x, 0.09, p.z);
    ring.scale.setScalar(1.3);
    group.add(ring);
  }
  let age = 0;
  return {
    group,
    update(dt, t, left) {
      age += dt;
      const up = Math.min(1, age / 0.35) * Math.min(1, left / 0.6);
      for (const s of spikes) { s.position.y = (up - 1) * 1.2; s.scale.y = 0.3 + up * 0.7; }
      mat.userData.u.uEmPulse.value = left < 2 ? 1 : 0.25;
    },
  };
}
