// 短防波堤、灯塔、消波块、远防波堤、远处渔船、系船浮标
import * as THREE from 'three';
import { Builder } from '../core/builder.js';
import { toonMaterial, pickU } from '../core/materials.js';
import { glassMaterial } from '../core/glass.js';
import { NOISE, ENV } from '../core/glsl.js';
import * as TX from '../core/textures.js';
import { rng, TAU, clamp, smooth, vnoise } from '../core/util.js';
import { SEABED_Y } from '../config.js';
import { wakeArrivals, wakeSignal } from '../director/voyage.js';

export const LIGHTHOUSE = { x: 3.75, y: 1.08, z: -10.5 };

function tetrapodBuilder() {
  const b = new Builder();
  const dirs = [[0, 1, 0], [0.943, -0.333, 0], [-0.471, -0.333, 0.816], [-0.471, -0.333, -0.816]].map((d) => new THREE.Vector3(...d).normalize());
  b.sphere(0.215, { c: 0xffffff, ws: 14, hs: 10, line: 0.0 });
  for (const d of dirs) {
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d);
    const m = new THREE.Matrix4().compose(d.clone().multiplyScalar(0.33), q, new THREE.Vector3(1, 1, 1));
    b.add(new THREE.CylinderGeometry(0.128, 0.225, 0.62, 14, 1, true), { m, c: 0xffffff });
    const m2 = new THREE.Matrix4().compose(d.clone().multiplyScalar(0.64), q, new THREE.Vector3(1, 1, 1));
    b.add(new THREE.CircleGeometry(0.128, 14).rotateX(-Math.PI / 2), { m: m2, c: 0xffffff });
  }
  return b.geometry();
}

function tetrapods(scene, reg) {
  const geo = tetrapodBuilder();
  const b = new Builder();
  const r = rng(2101);
  const cols = [0xbec2b6, 0xaeb6b0, 0xcbc9bb, 0x9ea9a6];
  const put = (x, y, z, s, col) => {
    b.add(geo.clone(), {
      p: [x, y, z], r: [r() * TAU, r() * TAU, r() * TAU], s,
      c: col ?? r.pick(cols),
      colorFn: (lx, ly, lz, wx, wy, wz) => {
        const c = col ?? baseCol;
        if (wy < 0.06) return [0.30, 0.43, 0.38];
        if (wy < 0.26) return [c[0] * 0.6, c[1] * 0.67, c[2] * 0.64];
        // 斑驳的水渍与海鸟痕
        const n = vnoise(wx * 3.1 + wy * 1.7, wz * 3.1);
        if (n > 0.66) return [c[0] * 0.84, c[1] * 0.86, c[2] * 0.85];
        return c;
      },
      spec: 0.3, wet: 0.35,
    });
  };
  let baseCol = [0.85, 0.86, 0.82];
  const cluster = (cx, cz, rx, rz, layers, s) => {
    for (let L = 0; L < layers; L++) {
      const shrink = 1 - L * 0.34;
      const step = 0.78 * s;
      for (let x = -rx * shrink; x <= rx * shrink; x += step) {
        for (let z = -rz * shrink; z <= rz * shrink; z += step) {
          if ((x * x) / (rx * rx) + (z * z) / (rz * rz) > 1.15) continue;
          const hex = r.pick(cols);
          baseCol = [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];
          const px = clamp(cx + x + r.range(-0.18, 0.18), -17.5, 17.45), pz = clamp(cz + z + r.range(-0.18, 0.18), -17.45, 17.4);
          put(px, -0.12 + L * 0.52 * s + r.range(-0.12, 0.12), pz, s * r.range(0.9, 1.08), null);
          if (L === 0 && r() < 0.5) reg.foam.push([px + r.range(-0.45, 0.45), pz + r.range(-0.45, 0.45)]);
        }
      }
    }
  };
  cluster(16.3, 15.6, 1.45, 2.0, 3, 1.0); // 东南角
  cluster(16.5, -15.0, 1.3, 2.4, 3, 1.0); // 东北角
  // 水下部分：一直堆到海床
  for (const [cx, cz, rx, rz] of [[16.3, 15.7, 1.3, 1.8], [16.5, -15.1, 1.2, 2.2]]) {
    for (let y = -0.72, L = 0; y > SEABED_Y; y -= 0.62, L++) {
      for (let k = 0; k < 11 + L * 2; k++) {
        const a = r() * TAU, d = Math.sqrt(r()) * (1 + L * 0.07);
        baseCol = [0.62, 0.72, 0.68];
        const px = clamp(cx + Math.cos(a) * rx * d, -17.5, 17.45), pz = clamp(cz + Math.sin(a) * rz * d, -17.45, 17.4);
        put(px, y + r.range(-0.15, 0.15), pz, r.range(0.85, 1.05), null);
      }
    }
  }
  // 短防波堤外侧与堤头
  for (let x = -4.4; x <= 5.0; x += 0.56) {
    baseCol = [0.82, 0.84, 0.8];
    put(x + r.range(-0.1, 0.1), r.range(-0.05, 0.14), -11.55 + r.range(-0.12, 0.08), 0.62, null);
    if (r() < 0.45) reg.foam.push([x + r.range(-0.2, 0.2), -12.05]);
  }
  for (const [x, z, y] of [
    [4.95, -11.15, 0.0], [5.25, -10.5, -0.02], [4.95, -9.85, 0.0], [5.15, -10.85, 0.34], [5.1, -10.1, 0.36], [4.55, -9.6, -0.05],
    [5.75, -11.0, -0.12], [5.85, -10.1, -0.1], [5.55, -9.45, -0.14], [5.55, -11.6, -0.14], [4.95, -9.3, -0.12], [5.6, -10.55, 0.22],
    [4.0, -9.45, -0.16], [3.2, -9.5, -0.2], [4.4, -11.6, 0.3], [5.0, -11.7, -0.05],
  ]) {
    baseCol = [0.76, 0.79, 0.75];
    put(x + r.range(-0.08, 0.08), y, z + r.range(-0.08, 0.08), 0.68, null);
    reg.foam.push([x + 0.3, z + (z > -10.5 ? 0.34 : -0.34)]);
  }
  // 堤头下方的支撑
  for (let k = 0; k < 16; k++) {
    baseCol = [0.6, 0.7, 0.66];
    put(r.range(4.4, 5.7), r.range(-1.9, -0.6), r.range(-11.4, -9.6), 0.75, null);
  }
  scene.add(b.mesh(toonMaterial({})));
  // 角落泡沫点补充
  for (const [x, z] of [[14.7, 14.2], [14.6, 15.9], [15.4, 13.4], [17.4, 13.2], [15.0, -13.4], [15.1, -15.6], [17.3, -12.4], [14.9, -17.0]]) reg.foam.push([x, z]);
}

function shortBreakwater(scene, reg) {
  const b = new Builder();
  const r = rng(2201);
  const x0 = -5, x1 = 4.55, zc = -10.5, w = 1.75, top = 1.06;
  b.box(x1 - x0, top - SEABED_Y - 0.2, w - 0.24, { p: [(x0 + x1) / 2, (top - 0.2 + SEABED_Y) / 2, zc], c: 0x98a29e, line: 0.4 });
  for (const side of [1, -1]) {
    for (let y = top - 0.22, row = 0; y > -1.9; y -= 0.45, row++) {
      let x = x0 + (row % 2) * 0.3;
      while (x < x1 - 0.05) {
        let bw = r.range(0.8, 1.35);
        if (x1 - x - bw < 0.35) bw = x1 - x;
        b.box(bw - 0.04, 0.41, 0.14, { p: [x + bw / 2, y - 0.21, zc + side * (w / 2 - 0.07 + r.range(-0.025, 0.02))], c: r.pick([0xb9beb7, 0xadb4ae, 0xc6c7bc]), bevel: 0.03, seg: 1 });
        x += bw;
      }
    }
  }
  let x = x0;
  while (x < x1 - 0.05) {
    let bw = 1.35;
    if (x1 - x - bw < 0.6) bw = x1 - x;
    b.box(bw - 0.03, 0.2, w + 0.08, { p: [x + bw / 2, top - 0.1, zc], c: r.pick([0xd8dad1, 0xcfd3cc, 0xdedfd5]), bevel: 0.03, seg: 1, spec: 0.45, wet: 0.65 });
    // 外侧胸墙
    b.box(bw - 0.05, 0.42, 0.34, { p: [x + bw / 2, top + 0.21, zc - w / 2 + 0.2], c: r.pick([0xd0d3ca, 0xc4c9c2]), bevel: 0.05, seg: 1, wet: 0.3 });
    x += bw;
  }
  b.box(0.2, top - SEABED_Y, w - 0.05, { p: [x1 - 0.08, (top + SEABED_Y) / 2, zc], c: 0xb4bab3 });
  // 堤上系缆柱与救生圈架
  for (const bx of [-2.6, 0.9]) {
    b.cyl(0.09, 0.12, 0.2, 12, { p: [bx, top + 0.1, zc + 0.55], c: 0x2a2f36, spec: 0.4 });
    b.sphere(0.13, { p: [bx, top + 0.23, zc + 0.55], s: [1, 0.6, 1], c: 0x2a2f36, spec: 0.4 });
  }
  b.rod([-0.9, top, zc - 0.42], [-0.9, top + 1.05, zc - 0.42], 0.03, { c: 0x8a9498 });
  b.torus(0.2, 0.055, { p: [-0.9, top + 0.82, zc - 0.36], c: 0xf26a2a, spec: 0.6, ts: 28, rs: 8 });
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * TAU + 0.78;
    b.box(0.11, 0.09, 0.13, { p: [-0.9 + Math.cos(a) * 0.2, top + 0.82 + Math.sin(a) * 0.2, zc - 0.36], r: [0, 0, a], c: 0xfbfaf4 });
  }
  scene.add(b.mesh(toonMaterial({})));
}

function lighthouse(scene, reg) {
  const b = new Builder();
  const glass = new Builder();
  const { x, y, z } = LIGHTHOUSE;
  b.group([x, y, z], () => {
    b.cyl(0.74, 0.8, 0.26, 28, { p: [0, 0.12, 0], c: 0xcfd3cb, wet: 0.4 });
    const H = 2.75, rb = 0.54, rt = 0.39;
    const bands = 5;
    for (let i = 0; i < bands; i++) {
      const a = i / bands, c = (i + 1) / bands;
      b.cyl(rb + (rt - rb) * c, rb + (rt - rb) * a, H / bands, 28, { p: [0, 0.25 + H * (a + c) / 2, 0], c: i % 2 ? 0xf7f6ee : 0xd8483a, spec: 0.55, wet: 0.35, open: true });
    }
    for (let i = 0; i <= bands; i++) b.torus(rb + (rt - rb) * (i / bands) + 0.004, 0.012, { p: [0, 0.25 + H * (i / bands), 0], r: [Math.PI / 2, 0, 0], c: 0xb9b4a8, ts: 32, rs: 4, line: 0.3 });
    // 门与小窗（朝向观众一侧）
    b.group([0, 0, 0], [0, 0.5, 0], () => {
      b.box(0.3, 0.55, 0.06, { p: [0, 0.53, rb - 0.03], c: 0x3c5862, bevel: 0.02 });
      b.box(0.36, 0.06, 0.1, { p: [0, 0.83, rb - 0.02], c: 0x8a9498 });
      b.sphere(0.02, { p: [0.09, 0.5, rb + 0.01], c: 0xd9b56a, spec: 1 });
      for (const [yy, rr] of [[1.55, 0.47], [2.4, 0.43]]) {
        b.torus(0.085, 0.018, { p: [0, yy, rr], c: 0x4a646c, ts: 18, rs: 6 });
        b.circle(0.08, 18, { p: [0, yy, rr + 0.004], c: 0xa9d8e0, spec: 1 });
      }
    });
    // 回廊
    const gy = 0.25 + H;
    b.cyl(0.64, 0.46, 0.12, 28, { p: [0, gy + 0.02, 0], c: 0x3c4a52 });
    b.cyl(0.66, 0.66, 0.05, 28, { p: [0, gy + 0.1, 0], c: 0xe9ebe2, spec: 0.5 });
    for (let k = 0; k < 18; k++) {
      const a = (k / 18) * TAU;
      b.rod([Math.cos(a) * 0.62, gy + 0.12, Math.sin(a) * 0.62], [Math.cos(a) * 0.62, gy + 0.42, Math.sin(a) * 0.62], 0.011, { c: 0x2f3a42 });
    }
    b.torus(0.62, 0.02, { p: [0, gy + 0.42, 0], r: [Math.PI / 2, 0, 0], c: 0x2f3a42, ts: 40, rs: 5 });
    // 灯室
    b.cyl(0.34, 0.36, 0.14, 20, { p: [0, gy + 0.19, 0], c: 0xf7f6ee });
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * TAU + 0.2;
      b.rod([Math.cos(a) * 0.32, gy + 0.26, Math.sin(a) * 0.32], [Math.cos(a) * 0.32, gy + 0.7, Math.sin(a) * 0.32], 0.016, { c: 0x2f3a42 });
    }
    glass.cyl(0.32, 0.32, 0.44, 20, { p: [0, gy + 0.48, 0], open: true });
    b.cyl(0.37, 0.37, 0.07, 24, { p: [0, gy + 0.735, 0], c: 0x8e2f28 });
    b.sphere(0.36, { p: [0, gy + 0.77, 0], s: [1, 0.75, 1], c: 0xd8483a, spec: 0.8, wet: 0.4, t0: 0, tl: Math.PI / 2, ws: 24, hs: 8 });
    b.sphere(0.07, { p: [0, gy + 1.07, 0], c: 0x8e2f28, spec: 0.8 });
    b.rod([0, gy + 1.1, 0], [0, gy + 1.45, 0], 0.01, { c: 0x2f3a42 });
    for (let k = 0; k < 14; k++) {
      const a = (k / 14) * TAU;
      reg.beads.push([x + Math.cos(a) * 0.3, y + gy + 0.9, z + Math.sin(a) * 0.3]);
    }
  });
  scene.add(b.mesh(toonMaterial({})));
  const g = new THREE.Mesh(glass.geometry(), glassMaterial({ alpha: 0.12, beads: 1 }));
  g.layers.set(1);
  g.renderOrder = 6;
  scene.add(g);

  // 灯与光束
  const lampY = y + 0.25 + 2.75 + 0.48;
  const uOn = { value: 0 };
  const lamp = new THREE.Mesh(
    new THREE.CylinderGeometry(0.13, 0.13, 0.26, 16),
    new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      uniforms: { uOn },
      vertexShader: 'varying vec3 vN; void main(){ vN = normalize(normalMatrix*normal); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: /* glsl */ `
        layout(location = 0) out highp vec4 oColor;
        layout(location = 1) out highp vec4 oNormal;
        varying vec3 vN; uniform float uOn;
        void main(){
          float f = abs(vN.z);
          vec3 off = mix(vec3(0.55,0.62,0.62), vec3(0.92,0.94,0.86), f);
          vec3 on = mix(vec3(1.0,0.82,0.42), vec3(1.0,0.98,0.86), f) * 1.55;
          oColor = vec4(mix(off, on, uOn), 1.0);
          oNormal = vec4(vN*0.5+0.5, 0.6);
        }`,
    })
  );
  lamp.position.set(x, lampY, z);
  scene.add(lamp);

  const beamGeo = new THREE.CylinderGeometry(1.15, 0.12, 9, 24, 1, true);
  beamGeo.translate(0, 4.5, 0);
  beamGeo.rotateZ(-Math.PI / 2);
  const beamMat = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms: { uOn, uTime: pickU('uTime').uTime },
    vertexShader: /* glsl */ `
      varying vec2 vUv; varying vec3 vN; varying vec3 vW;
      void main(){ vUv = uv; vec4 wp = modelMatrix*vec4(position,1.0); vW = wp.xyz; vN = normalize(mat3(modelMatrix)*normal);
        gl_Position = projectionMatrix*viewMatrix*wp; }`,
    fragmentShader: /* glsl */ `
      layout(location = 0) out highp vec4 oColor;
      varying vec2 vUv; varying vec3 vN; varying vec3 vW; uniform float uOn;
      void main(){
        vec3 V = normalize(cameraPosition - vW);
        float edge = pow(abs(dot(normalize(vN), V)), 1.6);
        float a = uOn * edge * (1.0 - vUv.y) * 0.42;
        // 卡通分层
        a = floor(a * 9.0 + 0.5) / 9.0;
        oColor = vec4(vec3(1.0, 0.92, 0.62) * a, a);
      }`,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
  const beam = new THREE.Group();
  for (const s of [0, Math.PI]) {
    const m = new THREE.Mesh(beamGeo, beamMat);
    m.rotation.y = s;
    m.layers.set(1);
    m.renderOrder = 9;
    beam.add(m);
  }
  beam.position.set(x, lampY, z);
  beam.visible = false;
  scene.add(beam);
  return {
    update(t, env) {
      const on = env.lighthouse;
      uOn.value = on;
      beam.visible = on > 0.01;
      beam.rotation.y = env.beamAngle;
    },
  };
}

function distantBreakwater(scene, reg) {
  const b = new Builder();
  const r = rng(2301);
  const z = -16.35;
  const segs = [[-5.0, 5.2], [8.0, 14.6]];
  for (const [a, c] of segs) {
    let x = a;
    while (x < c - 0.05) {
      let w = r.range(0.7, 1.05);
      if (c - x - w < 0.4) w = c - x;
      b.box(w - 0.02, 1.0, 0.62, { p: [x + w / 2, -0.1, z + r.range(-0.015, 0.015)], c: r.pick([0xaab6b4, 0xb6c0bd, 0x9fadab]), line: 0.7 });
      b.box(w - 0.02, 0.16, 0.78, { p: [x + w / 2, 0.45, z], c: r.pick([0xd2d9d4, 0xc8d1cd]), line: 0.7 });
      x += w;
    }
  }
  // 堤端小标灯
  for (const [x, col] of [[5.0, 0xf2f2ea], [8.2, 0x5aa890]]) {
    b.cyl(0.09, 0.13, 0.75, 10, { p: [x, 0.9, z], c: col });
    b.cyl(0.14, 0.14, 0.06, 10, { p: [x, 1.3, z], c: 0x56666c });
    b.sphere(0.08, { p: [x, 1.4, z], c: 0xfff2c0, emit: 0.7, ws: 8, hs: 6 });
  }
  // 远处的小消波块
  const geo = tetrapodBuilder();
  for (let i = 0; i < 90; i++) {
    const [a, c] = r.pick(segs);
    b.add(geo.clone(), { p: [r.range(a, c), r.range(-0.05, 0.14), z - r.range(0.42, 0.66)], r: [r() * 6, r() * 6, r() * 6], s: 0.34, c: r.pick([0xc2cbc7, 0xaab5b2]), line: 0.5 });
  }
  scene.add(b.mesh(toonMaterial({})));
}

function passingBoats(scene) {
  const make = (hull, house) => {
    const b = new Builder();
    b.extrude([[-1.1, 0.02], [0.75, 0.02], [1.35, 0.46], [-1.2, 0.36]], 0.68, { c: hull, bevel: 0.05 });
    b.box(2.3, 0.07, 0.72, { p: [-0.02, 0.38, 0], c: 0x3f7f90 });
    b.box(0.7, 0.45, 0.48, { p: [-0.45, 0.62, 0], c: house, bevel: 0.05 });
    b.box(0.74, 0.14, 0.5, { p: [-0.45, 0.7, 0], c: 0x4a6a78 });
    b.box(0.82, 0.06, 0.6, { p: [-0.45, 0.87, 0], c: 0xf2f4ee });
    b.rod([-0.3, 0.9, 0], [-0.3, 1.6, 0], 0.022, { c: 0xc4ced0 });
    b.rod([0.55, 0.4, 0], [0.55, 1.15, 0], 0.016, { c: 0x8a9498 });
    b.tri([0.55, 1.15, 0], [0.55, 0.9, 0], [0.85, 1.02, 0], { c: 0xe0563c });
    const g = new THREE.Group();
    const m = b.mesh(toonMaterial({ double: true }), { dynamic: true });
    g.add(m);
    g.scale.setScalar(0.62);
    scene.add(g);
    return g;
  };
  const boats = [
    { g: make(0xf2f4ee, 0xf6f6ee), z: -17.25, period: 96, phase: 0.6, cx: 6.0, amp: 10.0 },
    { g: make(0x6fa4b4, 0xf2e8d0), z: -17.55, period: 137, phase: 3.9, cx: 7.0, amp: 9.0 },
  ];
  return {
    positions: [],
    update(t) {
      this.positions.length = 0;
      for (const B of boats) {
        const w = TAU / B.period;
        const x = B.cx + Math.sin(t * w + B.phase) * B.amp;
        const v = Math.cos(t * w + B.phase);
        const heading = Math.PI * (1 - smooth(-0.14, 0.14, v));
        B.g.position.set(x, 0.01 + Math.sin(t * 1.7 + B.phase) * 0.02, B.z);
        B.g.rotation.set(Math.sin(t * 1.3 + B.phase) * 0.04, heading, 0, 'YXZ');
        this.positions.push([x, B.z, v, clamp(Math.abs(v) * 1.4, 0, 1)]);
      }
    },
  };
}

function mooringBuoys(scene, reg) {
  const list = [
    { x: 2.0, z: -3.9, n: 7, col: '#e07a2c' },
    { x: 8.3, z: -5.4, n: 12, col: '#d9503c' },
    { x: 12.9, z: 7.6, n: 3, col: '#e0a82c' },
  ];
  const buoys = list.map((B, i) => {
    const g = new THREE.Group();
    const b = new Builder();
    b.sphere(0.36, { p: [0, 0.14, 0], c: 0xffffff, spec: 0.8, wet: 0.5, ws: 28, hs: 18 });
    g.add(b.mesh(toonMaterial({ map: TX.buoyNumber(B.n, B.col) }), { dynamic: true }));
    const c = new Builder();
    c.torus(0.35, 0.022, { p: [0, 0.14 - 0.09, 0], r: [Math.PI / 2, 0, 0], c: 0x3c4a50, ts: 36, rs: 5 });
    c.cyl(0.045, 0.07, 0.18, 10, { p: [0, 0.54, 0], c: 0x44525a, spec: 0.6 });
    c.torus(0.075, 0.02, { p: [0, 0.68, 0], c: 0x44525a, ts: 16, rs: 6 });
    c.tube([[0, 0.7, 0], [0.08, 0.5, 0.1], [0.3, 0.12, 0.28], [0.55, -0.1, 0.45]], 0.028, { c: 0xe0662f, segs: 20 });
    // 水下锚绳
    c.tube([[0, -0.2, 0], [0.15, -1.3, 0.1], [0.3, -2.4, 0.3], [0.7, SEABED_Y + 0.1, 0.7]], 0.02, { c: 0x6a7a66, segs: 24, line: 0.4 });
    c.box(0.45, 0.25, 0.45, { p: [0.72, SEABED_Y + 0.12, 0.72], c: 0x8a928a, bevel: 0.04 });
    g.add(c.mesh(toonMaterial({}), { dynamic: true }));
    g.position.set(B.x, 0, B.z);
    scene.add(g);
    reg.beads.push([B.x, 0.5, B.z]);
    return { ...B, g, arrivals: wakeArrivals(B.x, B.z), phase: i * 2.1 };
  });
  return {
    list: buoys,
    update(t, env) {
      for (const B of buoys) {
        const wk = wakeSignal(B.arrivals, env.voyages, t);
        const gust = env.gustAt(B.x, B.z, t);
        B.g.position.set(B.x + Math.sin(t * 0.31 + B.phase) * 0.09, Math.sin(t * 1.5 + B.phase) * 0.03 + wk * 0.22, B.z + Math.cos(t * 0.27 + B.phase) * 0.08);
        B.g.rotation.set(
          Math.sin(t * 1.1 + B.phase) * 0.07 + wk * 0.5 + gust * 0.08 * Math.sin(t * 3),
          t * 0.02 + B.phase,
          Math.cos(t * 0.93 + B.phase) * 0.07 + wk * 0.3
        );
      }
    },
  };
}

export function buildHarbor(scene, reg) {
  shortBreakwater(scene, reg);
  tetrapods(scene, reg);
  distantBreakwater(scene, reg);
  const lh = lighthouse(scene, reg);
  const passing = passingBoats(scene);
  const buoys = mooringBuoys(scene, reg);
  return {
    passing,
    buoys,
    update(t, env) {
      lh.update(t, env);
      passing.update(t);
      buoys.update(t, env);
    },
  };
}

export { NOISE, ENV };
