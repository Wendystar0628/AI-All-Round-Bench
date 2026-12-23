// Everything beyond the board: sky, protocol layers below, neighbouring
// infrastructure, distant network clusters and moving data traffic.
import * as THREE from 'three';
import { Builder } from './geo.js';
import { RNG } from '../sim/rng.js';
import { makeUber, clock } from './materials.js';
import { THEMES, TILE } from './themes.js';
import { facility } from './facilities.js';
import { buildSkyline } from './skyline.js';

export function buildBackdrop(map, grid) {
  const theme = THEMES[map.theme];
  const group = new THREE.Group();
  const rng = new RNG(4242 + map.index * 17);
  const dyn = [];
  const halfW = (grid.W * TILE) / 2, halfH = (grid.H * TILE) / 2;

  group.add(sky(theme));
  group.add(protocolLayer(theme, -9, 1.0, 2.6, 0.4));
  group.add(protocolLayer(theme, -19, 2.4, -1.4, 0.32));
  group.add(protocolLayer(theme, -34, 5.5, 0.8, 0.3));

  // --- large installations particular to this kind of network
  const skyline = buildSkyline(map, halfW, halfH);
  group.add(skyline.group);
  dyn.push((dt, t) => skyline.update(dt, t));

  // --- neighbouring infrastructure floating around the board
  const mat = makeUber({ grime: 0.25, emBoost: 1.6 });
  const near = new Builder();
  const fans = [];
  const spots = [];
  for (let i = 0; i < 70 && spots.length < 24; i++) {
    const side = rng.int(0, 3);
    let x, z, y;
    if (side === 0) { x = rng.range(-halfW - 8, halfW + 8); z = -halfH - rng.range(4, 13); y = rng.range(-3.5, 0.2); }
    else if (side === 1) { x = halfW + rng.range(4.5, 14); z = rng.range(-halfH - 4, halfH); y = rng.range(-4, -0.4); }
    else if (side === 2) { x = -halfW - rng.range(4.5, 14); z = rng.range(-halfH - 4, halfH); y = rng.range(-4, -0.4); }
    else { x = rng.range(-halfW - 6, halfW + 6); z = halfH + rng.range(5, 11); y = rng.range(-6.5, -3.5); }
    if (map.theme === 'backbone' && Math.abs(z) < 3.2 && Math.abs(x) > halfW) continue; // keep the river open
    if (spots.some((s) => Math.hypot(s.x - x, s.z - z) < 5.2)) continue;
    if (skyline.spots.some((s) => Math.hypot(s.x - x, s.z - z) < 6.6)) continue;
    spots.push({ x, y, z });
  }
  for (const s of spots) island(near, s, map, theme, rng, fans);
  // cables linking islands back to the board
  for (let i = 0; i < spots.length; i += 2) {
    const s = spots[i];
    const ex = Math.max(-halfW, Math.min(halfW, s.x)), ez = Math.max(-halfH, Math.min(halfH, s.z));
    near.tube([[s.x, s.y - 0.4, s.z], [(s.x + ex) / 2, s.y - 2.6, (s.z + ez) / 2], [ex, -0.6, ez]], 0.06, { color: theme.edge, metal: 0.7, rough: 0.5, seg: 20 });
  }
  const nm = near.mesh(mat, { cast: false });
  group.add(nm);
  for (const f of fans) {
    const b = new Builder();
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      b.box(f.r * 0.9, 0.02, f.r * 0.28, { pos: [Math.cos(a) * f.r * 0.45, 0, -Math.sin(a) * f.r * 0.45], rot: [0.35, a, 0], color: 0x8ea3c4, metal: 0.8, rough: 0.35 });
    }
    const m = b.mesh(mat, { cast: false, receive: false });
    m.position.copy(f.pos);
    group.add(m);
    dyn.push((dt, t) => { m.rotation.y = t * f.speed; });
  }

  // --- deep skyline
  const far = new Builder();
  for (let i = 0; i < 90; i++) {
    const a = rng.range(0, Math.PI * 2);
    const r = rng.range(44, 95);
    const x = Math.cos(a) * r, z = Math.sin(a) * r * 0.85;
    const h = rng.range(8, 30), w = rng.range(1.6, 4.5);
    const y = -38 + h / 2 + rng.range(0, 8);
    if (z > 20 && y + h / 2 > -12) continue;
    far.box(w, h, w * rng.range(0.6, 1.2), { pos: [x, y, z], color: theme.edge, metal: 0.5, rough: 0.8 });
    const bands = rng.int(2, 6);
    for (let k = 0; k < bands; k++) {
      far.box(w * 1.02, 0.14, w * 0.3, { pos: [x, y - h / 2 + rng.range(1, h - 1), z], color: rng.next() < 0.2 ? theme.warm : theme.gridB, em: rng.range(0.5, 1.3) });
    }
    far.box(0.18, 0.6, 0.18, { pos: [x, y + h / 2 + 0.3, z], color: theme.accent, em: 1.6 });
  }
  group.add(far.mesh(mat, { cast: false, receive: false }));

  // --- distant clusters of other networks
  const clusters = new THREE.Group();
  group.add(clusters);
  const dot = dotTexture();
  for (let c = 0; c < 9; c++) {
    const a = (c / 9) * Math.PI * 2 + rng.range(-0.2, 0.2);
    const r = rng.range(70, 130);
    const center = new THREE.Vector3(Math.cos(a) * r, rng.range(-14, 26), Math.sin(a) * r);
    if (center.z > 30) center.y = -30;
    const n = rng.int(22, 46);
    const pts = [];
    for (let i = 0; i < n; i++) {
      pts.push(new THREE.Vector3(center.x + rng.range(-9, 9), center.y + rng.range(-5, 5), center.z + rng.range(-9, 9)));
    }
    const lines = [];
    for (let i = 0; i < n; i++) {
      const sorted = pts.map((p, j) => [p.distanceTo(pts[i]), j]).sort((u, v) => u[0] - v[0]);
      for (let k = 1; k <= 2; k++) lines.push(pts[i], pts[sorted[k][1]]);
    }
    const color = new THREE.Color(c % 3 === 0 ? theme.accent : c % 3 === 1 ? theme.gridB : theme.grid);
    const pg = new THREE.BufferGeometry().setFromPoints(pts);
    clusters.add(new THREE.Points(pg, new THREE.PointsMaterial({ map: dot, color, size: 2.0, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false })));
    const lg = new THREE.BufferGeometry().setFromPoints(lines);
    clusters.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.24, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })));
  }
  dyn.push((dt, t) => { clusters.rotation.y = t * 0.004; });

  // --- data traffic moving along sweeping curves
  const curves = [];
  for (let i = 0; i < 16; i++) {
    const a = rng.range(0, Math.PI * 2);
    const b = a + rng.range(1.6, 4.4);
    const y0 = rng.range(-14, -4), y1 = rng.range(-14, -4);
    const pts = [
      new THREE.Vector3(Math.cos(a) * 80, rng.range(-6, 14), Math.sin(a) * 80),
      new THREE.Vector3(Math.cos(a) * (halfW + 10), y0 - 3, Math.sin(a) * (halfH + 10)),
      new THREE.Vector3(rng.range(-8, 8), rng.range(-17, -12), rng.range(-6, 6)),
      new THREE.Vector3(Math.cos(b) * (halfW + 10), y1 - 3, Math.sin(b) * (halfH + 10)),
      new THREE.Vector3(Math.cos(b) * 80, rng.range(-6, 14), Math.sin(b) * 80),
    ];
    curves.push(new THREE.CatmullRomCurve3(pts));
  }
  const lineGeo = [];
  for (const c of curves) {
    const p = c.getPoints(80);
    for (let i = 0; i < p.length - 1; i++) lineGeo.push(p[i], p[i + 1]);
  }
  group.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(lineGeo), new THREE.LineBasicMaterial({ color: theme.grid, transparent: true, opacity: 0.22, depthWrite: false, blending: THREE.AdditiveBlending })));
  const PER = 22;
  const packets = new THREE.InstancedMesh(new THREE.BoxGeometry(0.1, 0.1, 0.7), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }), curves.length * PER);
  packets.frustumCulled = false;
  const infos = [];
  const col = new THREE.Color();
  for (let c = 0; c < curves.length; c++) {
    for (let i = 0; i < PER; i++) {
      infos.push({ c, u: rng.next(), speed: rng.range(0.018, 0.055), s: rng.range(0.6, 1.5) });
      col.set(rng.next() < 0.12 ? 0xff5a7a : rng.next() < 0.5 ? theme.gridB : theme.accent);
      packets.setColorAt(infos.length - 1, col);
    }
  }
  group.add(packets);
  const dummy = new THREE.Object3D();
  const pos = new THREE.Vector3(), tan = new THREE.Vector3();
  const lut = curves.map((c) => c.getSpacedPoints(160));
  dyn.push((dt, t) => {
    infos.forEach((q, i) => {
      const u = (q.u + t * q.speed) % 1;
      const pts = lut[q.c];
      const f = u * (pts.length - 1);
      const k = Math.min(pts.length - 2, Math.floor(f));
      pos.lerpVectors(pts[k], pts[k + 1], f - k);
      tan.subVectors(pts[k + 1], pts[k]).normalize();
      dummy.position.copy(pos);
      dummy.lookAt(pos.x + tan.x, pos.y + tan.y, pos.z + tan.z);
      dummy.scale.setScalar(q.s);
      dummy.updateMatrix();
      packets.setMatrixAt(i, dummy.matrix);
    });
    packets.instanceMatrix.needsUpdate = true;
  });

  // --- vertical service beams rising from the protocol layer
  const beamMat = new THREE.MeshBasicMaterial({ color: theme.gridB, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const bits = new THREE.InstancedMesh(new THREE.BoxGeometry(0.09, 0.45, 0.09), new THREE.MeshBasicMaterial({ color: theme.accent, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }), 120);
  bits.frustumCulled = false;
  const shafts = [];
  for (let i = 0; i < 20; i++) {
    const a = rng.range(0, Math.PI * 2), r = rng.range(1.05, 1.7);
    const x = Math.cos(a) * halfW * r, z = Math.sin(a) * halfH * r;
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 24, 5, 1, true), beamMat);
    m.position.set(x, -18, z);
    group.add(m);
    shafts.push({ x, z, o: rng.next() });
  }
  group.add(bits);
  dyn.push((dt, t) => {
    for (let i = 0; i < 120; i++) {
      const s = shafts[i % shafts.length];
      const u = (s.o + i * 0.173 + t * (0.06 + (i % 5) * 0.012)) % 1;
      dummy.position.set(s.x, -30 + u * 23, s.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      bits.setMatrixAt(i, dummy.matrix);
    }
    bits.instanceMatrix.needsUpdate = true;
  });

  return { group, update(dt, t) { for (const f of dyn) f(dt, t); } };
}

function island(b, s, map, theme, rng, fans) {
  const w = rng.range(2.6, 4.4), d = rng.range(2.4, 4.0);
  b.rbox(w, 0.45, d, 0.12, { pos: [s.x, s.y - 0.25, s.z], color: theme.edge, metal: 0.75, rough: 0.45 });
  b.box(w * 0.94, 0.04, d * 0.94, { pos: [s.x, s.y - 0.01, s.z], color: theme.facility, metal: 0.6, rough: 0.6 });
  b.box(w * 0.8, 0.05, 0.04, { pos: [s.x, s.y - 0.3, s.z + d / 2], color: theme.under, em: 1.2 });
  b.cyl(0.5, 0.12, 1.1, 8, { pos: [s.x, s.y - 1.02, s.z], color: theme.edge, metal: 0.8, rough: 0.45 });
  b.cyl(0.16, 0.16, 0.05, 8, { pos: [s.x, s.y - 1.6, s.z], color: theme.under, em: 2 });
  const n = w > 3.5 ? 2 : 1;
  for (let i = 0; i < n; i++) {
    const p = new THREE.Vector3(0, 0, 0);
    const info = { p, rng, theme };
    const off = n === 2 ? (i ? 0.95 : -0.95) : 0;
    b.group({ pos: [s.x + off, s.y, s.z], scale: rng.range(0.85, 1.15), rot: [0, rng.int(-1, 1) * 0.5, 0] }, () => {
      const before = fans.length;
      facility(map.theme, b, info, fans);
      for (let k = before; k < fans.length; k++) fans[k].pos.add(new THREE.Vector3(s.x + off, s.y, s.z));
    });
  }
}

function sky(theme) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(320, 40, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      uTop: { value: new THREE.Color(theme.skyTop) }, uMid: { value: new THREE.Color(theme.skyMid) },
      uLow: { value: new THREE.Color(theme.skyLow) }, uAcc: { value: new THREE.Color(theme.grid) }, uTime: clock,
    },
    vertexShader: `varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: /* glsl */`
      uniform vec3 uTop, uMid, uLow, uAcc; uniform float uTime; varying vec3 vD;
      float h(vec3 p){ p = fract(p*0.3183+0.1); p*=17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
      float n(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.0-2.0*f);
        return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x), mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),
                   mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x), mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y), f.z); }
      void main(){
        float y = vD.y;
        vec3 col = y > 0.0 ? mix(uMid, uTop, smoothstep(0.0, 0.6, y)) : mix(uMid, uLow, smoothstep(0.0, -0.45, y));
        col = mix(col, uTop*0.6, smoothstep(-0.55, -1.0, y));
        float neb = n(vD*3.2 + vec3(0.0, uTime*0.01, 0.0))*0.6 + n(vD*8.0)*0.4;
        col += uAcc * pow(neb, 4.0) * 0.28;
        float horizon = exp(-abs(y+0.05)*9.0);
        col += uLow * horizon * 0.45;
        vec3 g = floor(vD*230.0);
        float star = step(0.9965, h(g)) * (0.5 + 0.5*sin(uTime*1.7 + h(g+1.0)*40.0));
        col += vec3(0.6,0.75,1.0) * star * smoothstep(-0.3, 0.3, y);
        gl_FragColor = vec4(col, 1.0);
      }`,
  }));
  m.renderOrder = -10;
  m.frustumCulled = false;
  return m;
}

function protocolLayer(theme, y, cell, speed, alpha) {
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    uniforms: { uA: { value: new THREE.Color(theme.grid) }, uB: { value: new THREE.Color(theme.gridB) }, uTime: clock, uCell: { value: cell }, uSpeed: { value: speed }, uAlpha: { value: alpha } },
    vertexShader: `varying vec3 vP; void main(){ vP = (modelMatrix*vec4(position,1.0)).xyz; gl_Position = projectionMatrix*viewMatrix*vec4(vP,1.0); }`,
    fragmentShader: /* glsl */`
      uniform vec3 uA, uB; uniform float uTime, uCell, uSpeed, uAlpha; varying vec3 vP;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
      void main(){
        vec2 p = vP.xz / uCell;
        vec2 f = abs(fract(p) - 0.5);
        vec2 fw = fwidth(p) * 1.2;
        float lx = 1.0 - smoothstep(0.0, fw.y + 0.012, 0.5 - f.y);
        float lz = 1.0 - smoothstep(0.0, fw.x + 0.012, 0.5 - f.x);
        vec2 id = floor(p);
        // packets sliding along the grid lines
        float row = floor(p.y + 0.5), colm = floor(p.x + 0.5);
        float px = fract(p.x * 0.09 - uTime * uSpeed * 0.11 + h(vec2(row, 1.0)));
        float pz = fract(p.y * 0.09 + uTime * uSpeed * 0.09 + h(vec2(colm, 2.0)));
        float pulse = lx * smoothstep(0.86, 1.0, px) * step(0.55, h(vec2(row, 7.0))) + lz * smoothstep(0.86, 1.0, pz) * step(0.6, h(vec2(colm, 9.0)));
        // lit blocks that blink
        float blk = step(0.93, h(id)) * (0.5 + 0.5*sin(uTime*0.9 + h(id+3.0)*30.0));
        float inner = step(max(f.x, f.y), 0.32);
        vec3 col = uA * (max(lx,lz)*0.5 + blk*inner*0.28) + uB * pulse * 1.6;
        float fade = smoothstep(95.0, 14.0, length(vP.xz));
        float a = clamp(max(lx,lz)*0.5 + pulse + blk*inner*0.4, 0.0, 1.0) * fade * uAlpha;
        gl_FragColor = vec4(col, a);
      }`,
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(220, 220), mat);
  m.rotation.x = -Math.PI / 2;
  m.position.y = y;
  m.renderOrder = -5;
  return m;
}

export function dotTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.35, 'rgba(255,255,255,0.75)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
