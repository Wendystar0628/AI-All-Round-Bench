// Entry gateways and the core facilities that have to be defended.
import * as THREE from 'three';
import { Builder } from './geo.js';
import { DIRS, isRoadType } from '../sim/routing.js';
import { makeUber, makeGlow, makeHexShield, clock } from './materials.js';
import { THEMES, ROUTE_COLORS } from './themes.js';
import { tileWorld } from './terrain.js';

export function buildLandmarks(map, grid) {
  const theme = THEMES[map.theme];
  const group = new THREE.Group();
  const mat = makeUber({ grime: 0.2, emBoost: 2.0 });
  const dyn = [];
  const exits = new Map();

  const at = (x, z) => (x < 0 || z < 0 || x >= grid.W || z >= grid.H ? 'void' : grid.type[z * grid.W + x]);

  for (const [key, tile] of Object.entries(grid.entries)) {
    const x = tile % grid.W, z = (tile / grid.W) | 0;
    const d = DIRS.findIndex(([dx, dz]) => isRoadType(at(x + dx, z + dz)));
    const [dx, dz] = DIRS[d < 0 ? 2 : d];
    const p = tileWorld(grid, x, z);
    const g = gateway(map.entries[key], ROUTE_COLORS[key], theme, mat, dyn);
    g.position.set(p.x, 0, p.z);
    g.rotation.y = Math.atan2(dx, dz);
    group.add(g);
  }

  for (const [key, tile] of Object.entries(grid.exits)) {
    const x = tile % grid.W, z = (tile / grid.W) | 0;
    const p = tileWorld(grid, x, z);
    const core = coreFacility(map, key, theme, mat);
    core.group.position.set(p.x, 0, p.z);
    group.add(core.group);
    exits.set(tile, core);
    dyn.push((dt, t) => core.update(dt, t));
  }

  return {
    group,
    update(dt, t) { for (const f of dyn) f(dt, t); },
    hit(tile) { exits.get(tile)?.hit(); },
    setIntegrity(r) { for (const c of exits.values()) c.integrity = r; },
  };
}

// ------------------------------------------------------------------ gateways
function gateway(info, color, theme, mat, dyn) {
  const g = new THREE.Group();
  const b = new Builder();
  // pylons at the outer edge of the tile, road continues along +z
  for (const sx of [-0.9, 0.9]) {
    b.rbox(0.34, 1.85, 0.5, 0.06, { pos: [sx, 0.9, -0.55], color: theme.facility2, metal: 0.85, rough: 0.3 });
    b.rbox(0.46, 0.22, 0.62, 0.05, { pos: [sx, 0.11, -0.55], color: theme.edge, metal: 0.8, rough: 0.4 });
    b.box(0.06, 1.4, 0.04, { pos: [sx, 0.98, -0.285], color, em: 1.4 });
    b.cyl(0.09, 0.09, 0.14, 10, { pos: [sx, 1.92, -0.55], color: 0xff3b4e, em: 1.3 });
    for (let k = 0; k < 4; k++) b.box(0.36, 0.035, 0.52, { pos: [sx, 0.45 + k * 0.34, -0.55], color: theme.edge, metal: 0.7 });
    // approach rails
    b.box(0.07, 0.07, 0.95, { pos: [sx * 0.98, 0.1, 0.25], color, em: 0.6 });
  }
  b.rbox(2.14, 0.26, 0.42, 0.07, { pos: [0, 1.9, -0.55], color: theme.facility, metal: 0.85, rough: 0.3 });
  b.box(1.5, 0.05, 0.03, { pos: [0, 1.9, -0.325], color, em: 1.6 });
  // hazard chevrons on the threshold
  for (let k = -1; k <= 1; k++) {
    for (const s of [-1, 1]) b.box(0.3, 0.008, 0.07, { pos: [s * 0.12, 0.022, 0.05 + k * 0.28], rot: [0, s * 0.6, 0], color, em: 0.8 });
  }
  emblem(b, info.tag, color, theme);
  g.add(b.mesh(mat));

  // swirling intake
  const vortex = new THREE.Mesh(new THREE.PlaneGeometry(1.52, 1.66), new THREE.ShaderMaterial({
    uniforms: { uTime: clock, uColor: { value: new THREE.Color(color) } },
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: /* glsl */`
      uniform float uTime; uniform vec3 uColor; varying vec2 vUv;
      float h(vec2 p){ return fract(sin(dot(p, vec2(12.9,78.23)))*43758.5453); }
      void main(){
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p), a = atan(p.y, p.x);
        float swirl = 0.5 + 0.5*sin(a*5.0 + r*11.0 - uTime*5.0);
        vec2 cell = floor(vec2(vUv.x*14.0, vUv.y*18.0 + uTime*6.0));
        float glyph = step(0.82, h(cell));
        float edge = smoothstep(0.6, 1.0, max(abs(p.x), abs(p.y)));
        float alpha = (swirl*0.22*(1.0-r*0.5) + glyph*0.35 + edge*0.5) * smoothstep(1.02, 0.9, max(abs(p.x),abs(p.y)));
        vec3 col = mix(uColor, vec3(1.0, 0.2, 0.3), glyph*0.7);
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.85));
      }`,
  }));
  vortex.position.set(0, 0.93, -0.55);
  g.add(vortex);
  return g;
}

function emblem(b, tag, color, theme) {
  const y = 2.3, z = -0.55;
  const frame = theme.facility2;
  switch (tag) {
    case 'WEB':
      b.rbox(0.78, 0.52, 0.06, 0.03, { pos: [0, y + 0.04, z], color: frame, metal: 0.7 });
      b.box(0.7, 0.34, 0.02, { pos: [0, y - 0.01, z + 0.035], color: 0x0b1530 });
      for (let i = 0; i < 3; i++) b.cyl(0.028, 0.028, 0.02, 8, { pos: [-0.3 + i * 0.075, y + 0.23, z + 0.035], rot: [Math.PI / 2, 0, 0], color: [0xff5a5a, 0xffc22a, 0x4cf07a][i], em: 1.4 });
      for (let i = 0; i < 3; i++) b.box(0.5 - i * 0.1, 0.035, 0.012, { pos: [-0.05, y + 0.07 - i * 0.085, z + 0.05], color, em: 1.2 });
      break;
    case 'MAIL':
      b.rbox(0.78, 0.48, 0.08, 0.02, { pos: [0, y, z], color: 0xe8eefc, metal: 0.2, rough: 0.5 });
      b.box(0.46, 0.035, 0.02, { pos: [-0.18, y + 0.06, z + 0.05], rot: [0, 0, -0.56], color, em: 1.3 });
      b.box(0.46, 0.035, 0.02, { pos: [0.18, y + 0.06, z + 0.05], rot: [0, 0, 0.56], color, em: 1.3 });
      b.sphere(0.07, { pos: [0.34, y + 0.24, z + 0.06], color: 0xff3b4e, em: 1.5 });
      break;
    case 'INET':
      b.sphere(0.3, { pos: [0, y + 0.06, z], color: 0x16345e, metal: 0.4, rough: 0.35, ws: 20, hs: 14 });
      for (const r of [[0, 0, 0], [Math.PI / 2, 0, 0], [0, Math.PI / 2, 0], [Math.PI / 2, 0.9, 0]]) b.torus(0.305, 0.011, { pos: [0, y + 0.06, z], rot: r, color, em: 1.2, rs: 36 });
      b.torus(0.42, 0.012, { pos: [0, y + 0.06, z], rot: [1.2, 0.3, 0], color, em: 0.8, rs: 40 });
      break;
    case 'CLOUD':
      for (const [x, dy, r] of [[-0.26, -0.02, 0.19], [0, 0.1, 0.28], [0.27, 0, 0.2], [0.06, -0.06, 0.22]]) b.sphere(r, { pos: [x, y + dy, z], scale: [1, 0.85, 0.7], color: 0xd9e4ff, em: 0.18, metal: 0.1, rough: 0.6 });
      b.box(0.04, 0.2, 0.03, { pos: [0, y + 0.02, z + 0.22], color, em: 1.6 });
      b.cone(0.08, 0.1, 4, { pos: [0, y - 0.12, z + 0.22], rot: [Math.PI, 0, 0], color, em: 1.6 });
      break;
    case 'BRANCH':
      b.box(0.46, 0.5, 0.3, { pos: [-0.1, y + 0.02, z], color: frame, metal: 0.7 });
      b.box(0.28, 0.32, 0.26, { pos: [0.27, y - 0.07, z], color: theme.facility, metal: 0.7 });
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) b.box(0.08, 0.07, 0.012, { pos: [-0.23 + i * 0.13, y - 0.11 + j * 0.13, z + 0.157], color: (i + j) % 2 ? color : 0xffd9a0, em: 1.0 });
      break;
    case 'JUMP':
      b.rbox(0.8, 0.5, 0.1, 0.03, { pos: [0, y + 0.02, z], color: frame, metal: 0.8 });
      b.box(0.7, 0.4, 0.012, { pos: [0, y + 0.02, z + 0.055], color: 0x07100c });
      b.box(0.17, 0.035, 0.012, { pos: [-0.22, y + 0.11, z + 0.066], rot: [0, 0, -0.6], color, em: 1.5 });
      b.box(0.17, 0.035, 0.012, { pos: [-0.22, y + 0.02, z + 0.066], rot: [0, 0, 0.6], color, em: 1.5 });
      b.box(0.22, 0.035, 0.012, { pos: [0.02, y - 0.06, z + 0.066], color, em: 1.5 });
      break;
    case 'OFFICE':
      b.box(0.62, 0.44, 0.08, { pos: [0, y + 0.02, z], color: 0x26324f, metal: 0.6 });
      b.box(0.54, 0.36, 0.012, { pos: [0, y + 0.02, z + 0.047], color, em: 0.55 });
      for (let i = 0; i < 4; i++) b.box(0.4 - i * 0.05, 0.022, 0.012, { pos: [-0.04, y + 0.12 - i * 0.07, z + 0.058], color: 0x0a1020 });
      b.box(0.08, 0.14, 0.05, { pos: [0, y - 0.25, z], color: frame });
      break;
    default: // VENDOR: maintenance container with a wrench
      b.box(0.82, 0.42, 0.36, { pos: [0, y, z], color: 0xc98526, metal: 0.55, rough: 0.55 });
      for (let i = -3; i <= 3; i++) b.box(0.035, 0.42, 0.015, { pos: [i * 0.11, y, z + 0.19], color: 0x8a5a18 });
      b.box(0.07, 0.34, 0.03, { pos: [0, y, z + 0.215], rot: [0, 0, 0.78], color: 0xe8eefc, metal: 0.9, rough: 0.25 });
      b.torus(0.075, 0.028, { pos: [-0.14, y + 0.14, z + 0.215], color: 0xe8eefc, metal: 0.9, rough: 0.25, arc: 4.6, rs: 20 });
  }
}

// ------------------------------------------------------------------ cores
function coreFacility(map, key, theme, mat) {
  const group = new THREE.Group();
  const base = new Builder();
  let color = 0x6fe6ff, css = '#6fe6ff';
  const style = map.theme === 'enterprise' ? 'database' : map.theme === 'backbone' ? 'datacenter' : key === 'X' ? 'process' : 'interlock';
  if (style === 'datacenter' && key === 'Y') { color = 0xff8ad8; css = '#ff8ad8'; }
  if (style === 'process') { color = 0xffa53a; css = '#ffa53a'; }
  if (style === 'interlock') { color = 0x7dff9c; css = '#7dff9c'; }

  // four pylons keep the road under the core open
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    base.rbox(0.36, 0.2, 0.36, 0.05, { pos: [sx * 0.9, 0.1, sz * 0.9], color: theme.facility, metal: 0.85, rough: 0.35 });
    if (style === 'datacenter') {
      base.rbox(0.34, 1.5 + (sz < 0 ? 0.45 : 0), 0.34, 0.05, { pos: [sx * 0.9, (1.5 + (sz < 0 ? 0.45 : 0)) / 2 + 0.1, sz * 0.9], color: theme.facility2, metal: 0.85, rough: 0.28 });
      for (let k = 0; k < 7; k++) base.box(0.2, 0.035, 0.012, { pos: [sx * 0.9, 0.35 + k * 0.17, sz * 0.9 + 0.176], color: k % 3 === 0 ? 0xffd9a0 : color, em: 1.3 });
    } else {
      base.cyl(0.09, 0.14, 1.55, 10, { pos: [sx * 0.9, 0.95, sz * 0.9], color: theme.facility2, metal: 0.9, rough: 0.28 });
      for (const y of [0.55, 1.1, 1.6]) base.torus(0.13, 0.025, { pos: [sx * 0.9, y, sz * 0.9], rot: [Math.PI / 2, 0, 0], color, em: 1.0, rs: 16 });
      base.sphere(0.1, { pos: [sx * 0.9, 1.8, sz * 0.9], color, em: 1.8 });
    }
  }
  base.torus(1.02, 0.04, { pos: [0, 0.05, 0], rot: [Math.PI / 2, 0, 0], color, em: 0.9, rs: 48 });
  if (style === 'process') {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.39;
      base.cyl(0.05, 0.05, 0.7, 8, { pos: [Math.cos(a) * 0.82, 1.75, Math.sin(a) * 0.82], color: theme.facility2, metal: 0.9 });
      base.cyl(0.052, 0.052, 0.22, 8, { pos: [Math.cos(a) * 0.82, 1.95, Math.sin(a) * 0.82], color, em: 1.6 });
    }
    base.torus(0.82, 0.06, { pos: [0, 1.42, 0], rot: [Math.PI / 2, 0, 0], color: theme.facility, metal: 0.9, rs: 40 });
  }
  group.add(base.mesh(mat));

  const floating = new THREE.Group();
  floating.position.y = 2.0;
  group.add(floating);
  const fb = new Builder();
  const rings = [];
  if (style === 'database') {
    for (let k = 0; k < 3; k++) {
      const y = -0.42 + k * 0.42;
      fb.cyl(0.66, 0.66, 0.3, 32, { pos: [0, y, 0], color: 0x8ea8d6, metal: 0.8, rough: 0.3 });
      fb.cyl(0.675, 0.675, 0.05, 32, { pos: [0, y + 0.06, 0], color, em: 0.75 });
      fb.cyl(0.5, 0.5, 0.33, 32, { pos: [0, y, 0], color: theme.facility, metal: 0.8 });
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + k;
        fb.box(0.06, 0.08, 0.03, { pos: [Math.cos(a) * 0.668, y - 0.06, Math.sin(a) * 0.668], rot: [0, -a + Math.PI / 2, 0], color: 0x52f2c4, em: 1.7 });
      }
    }
    fb.dome(0.48, { pos: [0, 0.57, 0], scale: [1, 0.45, 1], color: 0x8ea8d6, metal: 0.8, rough: 0.3 });
  } else if (style === 'datacenter') {
    fb.rbox(0.86, 0.86, 0.86, 0.08, { rot: [0.62, 0.785, 0], color: theme.facility2, metal: 0.85, rough: 0.22 });
    for (let i = 0; i < 3; i++) {
      fb.box(0.9, 0.035, 0.035, { rot: [0.62, 0.785 + i * 2.094, 0], pos: [0, 0, 0], color, em: 1.6 });
    }
    fb.octa(0.62, { color, em: 0.9, metal: 0.2, rough: 0.3, scale: [1, 1.15, 1] });
  } else if (style === 'process') {
    fb.sphere(0.42, { color: 0xffc068, em: 1.8, metal: 0.1, rough: 0.4, ws: 24, hs: 18 });
    for (const r of [[0, 0, 0], [Math.PI / 2, 0, 0], [0, 0, Math.PI / 2]]) fb.torus(0.55, 0.035, { rot: r, color: theme.facility2, metal: 0.95, rough: 0.25, rs: 36 });
  } else {
    fb.octa(0.7, { color: 0x5f6a70, metal: 0.95, rough: 0.3, scale: [1, 0.95, 1] });
    fb.box(1.0, 0.12, 1.0, { rot: [0, Math.PI / 4, 0], color: theme.facility2, metal: 0.85, rough: 0.35 });
    fb.box(0.3, 0.3, 0.08, { pos: [0, 0.0, 0.56], color, em: 1.2 });
    fb.torus(0.11, 0.035, { pos: [0, 0.2, 0.56], color: theme.facility2, metal: 0.9, arc: Math.PI, rs: 16 });
  }
  const body = fb.mesh(mat);
  floating.add(body);

  for (let k = 0; k < 2; k++) {
    const rb = new Builder();
    rb.torus(0.96 + k * 0.14, 0.022, { rot: [Math.PI / 2, 0, 0], color, em: 1.1, rs: 64 });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      rb.box(0.14, 0.06, 0.06, { pos: [Math.cos(a) * (0.96 + k * 0.14), 0, Math.sin(a) * (0.96 + k * 0.14)], rot: [0, -a, 0], color: 0xe8f2ff, metal: 0.8, rough: 0.3 });
    }
    const ring = rb.mesh(mat, { cast: false });
    floating.add(ring);
    rings.push(ring);
  }

  const shield = new THREE.Mesh(new THREE.SphereGeometry(1.28, 24, 16), makeHexShield(color, { opacity: 0.13, scale: 5, fill: 0.004 }));
  floating.add(shield);
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.5, 1.9, 16, 1, true), makeGlow(color, { opacity: 0.07 }));
  beam.position.y = 0.95;
  group.add(beam);

  const core = {
    group, css, integrity: 1, flash: 0,
    hit() { this.flash = 1; },
    update(dt, t) {
      this.flash = Math.max(0, this.flash - dt * 1.3);
      floating.position.y = 2.02 + Math.sin(t * 1.3) * 0.07 + (this.flash > 0 ? Math.sin(t * 60) * 0.05 * this.flash : 0);
      body.rotation.y = style === 'interlock' ? Math.sin(t * 0.5) * 0.6 : t * 0.35;
      rings[0].rotation.set(Math.sin(t * 0.7) * 0.35, t * 0.6, 0);
      rings[1].rotation.set(0.25 + Math.cos(t * 0.5) * 0.3, -t * 0.45, Math.sin(t * 0.4) * 0.3);
      const danger = this.integrity < 0.45 ? 0.5 + 0.5 * Math.sin(t * 8) : 0;
      shield.material.uniforms.uHit.value = this.flash * 0.8 + danger * 0.15;
      shield.material.uniforms.uColor.value.set(this.flash > 0.02 || danger > 0.5 ? 0xff3355 : color);
      beam.material.color.set(this.flash > 0.02 ? 0xff3355 : color);
      beam.material.opacity = 0.06 + this.flash * 0.35 + Math.sin(t * 3) * 0.015;
    },
  };
  return core;
}
