// Battlefield tiles: links, legacy links, switch nodes, platforms, facilities and gaps.
import * as THREE from 'three';
import { Builder } from './geo.js';
import { RNG } from '../sim/rng.js';
import { DIRS, isRoadType } from '../sim/routing.js';
import { THEMES, TILE } from './themes.js';
import { makeUber, makeGlow, clock } from './materials.js';
import { facility } from './facilities.js';
import { floorLabel } from './textsprite.js';

export function tileWorld(grid, x, z) {
  return new THREE.Vector3((x - (grid.W - 1) / 2) * TILE, 0, (z - (grid.H - 1) / 2) * TILE);
}

export function buildTerrain(map, grid) {
  const theme = THEMES[map.theme];
  const group = new THREE.Group();
  const rng = new RNG(911 + map.index);
  const solid = new Builder();     // shadow-casting structures
  const floor = new Builder();     // flat road surfaces (receive shadows only)
  const dyn = [];                  // per-frame updaters
  const nodes = new Map();
  const animated = new Builder();  // fans and similar go into separate meshes

  const at = (x, z) => (x < 0 || z < 0 || x >= grid.W || z >= grid.H ? 'void' : grid.type[z * grid.W + x]);
  const fans = [];
  const gapTiles = [];

  for (let z = 0; z < grid.H; z++) {
    for (let x = 0; x < grid.W; x++) {
      const t = at(x, z);
      if (t === 'void') continue;
      const p = tileWorld(grid, x, z);
      const roads = DIRS.map(([dx, dz]) => isRoadType(at(x + dx, z + dz)));
      const info = { x, z, p, roads, theme, rng, at };
      if (t === 'link' || t === 'entry' || t === 'exit') roadTile(solid, floor, info);
      else if (t === 'legacy') legacyTile(solid, floor, info);
      else if (t === 'node') {
        roadTile(solid, floor, info, true);
        nodes.set(z * grid.W + x, nodeDevice(group, solid, info));
      } else if (t === 'platform') platformTile(solid, floor, info);
      else if (t === 'obstacle') {
        padTile(solid, info);
        facility(map.theme, solid, info, fans);
      } else if (t === 'gap') gapTiles.push(info);
    }
  }

  if (gapTiles.length) {
    if (map.theme === 'industrial') airGap(group, solid, grid, gapTiles, theme, dyn);
    else dataRiver(group, solid, grid, gapTiles, theme);
  }

  const mat = makeUber({ grime: 0.32, emBoost: 1.9 });
  const solidMesh = solid.mesh(mat);
  const floorMesh = floor.mesh(mat, { cast: false });
  group.add(solidMesh, floorMesh);

  for (const f of fans) {
    const b = new Builder();
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      b.box(f.r * 0.9, 0.02, f.r * 0.28, { pos: [Math.cos(a) * f.r * 0.45, 0, -Math.sin(a) * f.r * 0.45], rot: [0.35, a, 0], color: 0x8ea3c4, metal: 0.8, rough: 0.35 });
    }
    b.cyl(f.r * 0.2, f.r * 0.2, 0.08, 10, { color: theme.accent, em: 0.5 });
    const m = b.mesh(mat);
    m.position.copy(f.pos);
    group.add(m);
    dyn.push((dt, t) => { m.rotation.y = t * f.speed; });
  }

  // Zone names painted over the void.
  for (const l of map.labels || []) {
    const s = floorLabel(l.text, 0.95, { size: 72, color: '#cfe9ff', glow: '#2aa7ff', weight: 700 });
    s.position.copy(tileWorld(grid, l.x, l.z));
    s.position.y = 0.04;
    if (l.x < -0.2) s.rotation.z = Math.PI / 2;
    s.renderOrder = 2;
    group.add(s);
  }

  return {
    group, nodes,
    update(dt, t) { for (const f of dyn) f(dt, t); },
  };
}

// ------------------------------------------------------------------ roads
function underside(b, { p, theme, rng }, depth = 0.3) {
  b.box(1.5, depth, 1.5, { pos: [p.x, -0.3 - depth / 2, p.z], color: 0x0b1122, metal: 0.7, rough: 0.55 });
  b.cyl(0.26, 0.14, 0.22, 8, { pos: [p.x, -0.3 - depth - 0.11, p.z], color: 0x1a2440, metal: 0.8, rough: 0.4 });
  b.cyl(0.12, 0.12, 0.03, 8, { pos: [p.x, -0.3 - depth - 0.235, p.z], color: theme.under, em: 1.6 });
  if (rng.next() < 0.45) {
    const sx = rng.next() < 0.5 ? -1 : 1, sz = rng.next() < 0.5 ? -1 : 1;
    b.tube([[p.x + sx * 0.7, -0.32, p.z + sz * 0.7], [p.x + sx * 0.8, -0.8, p.z + sz * 0.45], [p.x + sx * 0.4, -0.62, p.z + sz * 0.1]], 0.035, { color: 0x16203a, rough: 0.7 });
  }
}

function roadTile(solid, floor, info, isNode = false) {
  const { p, roads, theme, rng } = info;
  solid.rbox(1.99, 0.3, 1.99, 0.04, { pos: [p.x, -0.16, p.z], color: theme.edge, metal: 0.65, rough: 0.45 });
  // Surface plate, reaching the border only where the road continues.
  floor.box(1.56, 0.02, 1.56, { pos: [p.x, 0.0, p.z], color: theme.road, metal: 0.45, rough: 0.55 });
  DIRS.forEach(([dx, dz], d) => {
    const horiz = dz === 0;
    if (roads[d]) {
      floor.box(horiz ? 0.22 : 1.56, 0.02, horiz ? 1.56 : 0.22, { pos: [p.x + dx * 0.89, 0.0, p.z + dz * 0.89], color: theme.road, metal: 0.45, rough: 0.55 });
      // circuit guide toward the neighbour
      floor.box(horiz ? 0.96 : 0.055, 0.006, horiz ? 0.055 : 0.96, { pos: [p.x + dx * 0.5, 0.014, p.z + dz * 0.5], color: theme.guide, em: 0.5 });
      for (const side of [-1, 1]) {
        floor.box(horiz ? 0.55 : 0.025, 0.006, horiz ? 0.025 : 0.55, { pos: [p.x + dx * 0.72 + (horiz ? 0 : side * 0.5), 0.013, p.z + dz * 0.72 + (horiz ? side * 0.5 : 0)], color: theme.roadLight, em: 0.12 });
      }
    } else {
      // raised curb with status LEDs on closed sides
      solid.box(horiz ? 0.14 : 1.99, 0.1, horiz ? 1.99 : 0.14, { pos: [p.x + dx * 0.92, 0.04, p.z + dz * 0.92], color: theme.edge, metal: 0.75, rough: 0.35 });
      for (let k = -1; k <= 1; k++) {
        solid.box(horiz ? 0.035 : 0.14, 0.025, horiz ? 0.14 : 0.035, { pos: [p.x + dx * 0.92 + (horiz ? 0 : k * 0.55), 0.098, p.z + dz * 0.92 + (horiz ? k * 0.55 : 0)], color: theme.accent, em: 0.8 });
      }
      solid.box(horiz ? 0.02 : 1.8, 0.05, horiz ? 1.8 : 0.02, { pos: [p.x + dx * 1.0, -0.18, p.z + dz * 1.0], color: theme.under, em: 0.55 });
    }
  });
  if (!isNode) {
    floor.box(0.17, 0.008, 0.17, { pos: [p.x, 0.015, p.z], rot: [0, Math.PI / 4, 0], color: theme.guide, em: 0.55 });
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      floor.cyl(0.045, 0.045, 0.02, 8, { pos: [p.x + sx * 0.66, 0.015, p.z + sz * 0.66], color: 0x8aa0c8, metal: 0.95, rough: 0.3 });
    }
    const v = rng.int(0, 3);
    const sx = rng.next() < 0.5 ? -1 : 1, sz = rng.next() < 0.5 ? -1 : 1;
    if (v === 0) for (let k = 0; k < 4; k++) floor.box(0.3, 0.006, 0.035, { pos: [p.x + sx * 0.42, 0.013, p.z + sz * 0.3 + k * 0.07], color: 0x0c1428, rough: 0.8 });
    else if (v === 1) {
      floor.box(0.34, 0.012, 0.24, { pos: [p.x + sx * 0.42, 0.016, p.z + sz * 0.42], color: theme.edge, metal: 0.8, rough: 0.35 });
      floor.box(0.06, 0.008, 0.06, { pos: [p.x + sx * 0.5, 0.026, p.z + sz * 0.45], color: theme.led, em: 1.2 });
    } else if (v === 2) floor.box(0.5, 0.006, 0.02, { pos: [p.x + sx * 0.35, 0.013, p.z + sz * 0.52], rot: [0, 0.5 * sx * sz, 0], color: theme.roadLight, em: 0.2 });
  }
  underside(solid, info);
}

function legacyTile(solid, floor, info) {
  const { p, roads, rng, theme } = info;
  solid.rbox(1.99, 0.3, 1.99, 0.03, { pos: [p.x, -0.16, p.z], color: 0x2a1c12, metal: 0.55, rough: 0.75 });
  floor.box(1.7, 0.02, 1.7, { pos: [p.x, 0.0, p.z], color: 0x5c4129, metal: 0.5, rough: 0.78 });
  const vertical = roads[0] || roads[2] ? !(roads[1] && roads[3]) : false;
  // ribbon cable of an old bus running along the road direction
  const colors = [0x8c6a3f, 0x6b7a5a, 0x9a5b36, 0x74613f, 0x8c6a3f];
  colors.forEach((c, i) => {
    const off = -0.3 + i * 0.15;
    floor.box(vertical ? 0.09 : 1.9, 0.014, vertical ? 1.9 : 0.09, { pos: [p.x + (vertical ? off : 0), 0.014, p.z + (vertical ? 0 : off)], color: c, metal: 0.4, rough: 0.7 });
  });
  for (let k = -1; k <= 1; k += 2) {
    floor.box(vertical ? 0.9 : 0.16, 0.06, vertical ? 0.16 : 0.9, { pos: [p.x + (vertical ? 0 : k * 0.55), 0.03, p.z + (vertical ? k * 0.55 : 0)], color: 0x3a2a1c, metal: 0.6, rough: 0.6 });
    // amber dashed warning edge
    for (let i = -3; i <= 3; i += 2) {
      floor.box(vertical ? 0.05 : 0.2, 0.008, vertical ? 0.2 : 0.05, { pos: [p.x + (vertical ? k * 0.78 : i * 0.22), 0.015, p.z + (vertical ? i * 0.22 : k * 0.78)], color: 0xffa31f, em: 0.55 });
    }
  }
  for (let i = 0; i < 4; i++) {
    floor.box(rng.range(0.2, 0.55), 0.004, 0.015, { pos: [p.x + rng.range(-0.55, 0.55), 0.024, p.z + rng.range(-0.55, 0.55)], rot: [0, rng.range(0, 3.14), 0], color: 0x140d08, rough: 1 });
  }
  DIRS.forEach(([dx, dz], d) => {
    if (roads[d]) return;
    const horiz = dz === 0;
    solid.box(horiz ? 0.14 : 1.99, 0.09, horiz ? 1.99 : 0.14, { pos: [p.x + dx * 0.92, 0.03, p.z + dz * 0.92], color: 0x35251a, metal: 0.6, rough: 0.7 });
    if (rng.next() < 0.6) {
      solid.rbox(0.26, 0.24, 0.26, 0.04, { pos: [p.x + dx * 0.86 + (horiz ? 0 : rng.range(-0.6, 0.6)), 0.19, p.z + dz * 0.86 + (horiz ? rng.range(-0.6, 0.6) : 0)], color: 0x6b5a46, metal: 0.3, rough: 0.8 });
    }
  });
  underside(solid, { ...info, theme: { ...theme, under: 0xff9a2a } });
}

function nodeDevice(group, solid, { p, roads, theme }) {
  solid.cyl(0.86, 0.92, 0.07, 32, { pos: [p.x, 0.035, p.z], color: theme.edge, metal: 0.85, rough: 0.3 });
  solid.cyl(0.6, 0.66, 0.05, 32, { pos: [p.x, 0.09, p.z], color: theme.platformTop, metal: 0.75, rough: 0.35 });
  solid.torus(0.5, 0.018, { pos: [p.x, 0.118, p.z], rot: [Math.PI / 2, 0, 0], color: theme.accent, em: 0.7, rs: 40 });
  DIRS.forEach(([dx, dz], d) => {
    const horiz = dz === 0;
    if (roads[d]) {
      solid.rbox(horiz ? 0.18 : 0.62, 0.17, horiz ? 0.62 : 0.18, 0.04, { pos: [p.x + dx * 0.9, 0.09, p.z + dz * 0.9 ], color: theme.facility2, metal: 0.8, rough: 0.35 });
      for (let k = -1.5; k <= 1.5; k++) {
        solid.box(0.06, 0.02, 0.06, { pos: [p.x + dx * 0.9 + (horiz ? 0 : k * 0.13), 0.185, p.z + dz * 0.9 + (horiz ? k * 0.13 : 0)], color: theme.led, em: 1.3 });
      }
    }
  });
  // switch emblem: two opposed arrows
  for (const s of [-1, 1]) {
    solid.box(0.42, 0.02, 0.07, { pos: [p.x - s * 0.06, 0.128, p.z + s * 0.13], color: 0xe8f6ff, em: 0.55 });
    solid.cone(0.11, 0.18, 4, { pos: [p.x + s * 0.21, 0.128, p.z + s * 0.13], rot: [0, 0, -s * Math.PI / 2], scale: [1, 1, 0.25], color: 0xe8f6ff, em: 0.55 });
  }
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    solid.cyl(0.085, 0.11, 0.34, 8, { pos: [p.x + sx * 0.8, 0.17, p.z + sz * 0.8], color: theme.facility2, metal: 0.85, rough: 0.3 });
    solid.sphere(0.06, { pos: [p.x + sx * 0.8, 0.37, p.z + sz * 0.8], color: theme.accent, em: 1.1 });
  }
  const ringMat = makeGlow(0x3dffb0, { opacity: 0.9, additive: false });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.7, 0.8, 40), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(p.x, 0.082, p.z);
  const halo = new THREE.Mesh(new THREE.RingGeometry(0.93, 1.05, 4, 1, Math.PI / 4), makeGlow(0x3dffb0, { opacity: 0.35 }));
  halo.rotation.x = -Math.PI / 2;
  halo.position.set(p.x, 0.05, p.z);
  halo.scale.setScalar(1.25);
  group.add(ring, halo);
  return { ring, halo, cooldown: null, pos: p.clone() };
}

function platformTile(solid, floor, info) {
  const { p, theme, rng } = info;
  solid.rbox(1.76, 0.82, 1.76, 0.1, { pos: [p.x, 0.1, p.z], color: theme.facility, metal: 0.7, rough: 0.45 });
  solid.rbox(1.88, 0.1, 1.88, 0.03, { pos: [p.x, -0.3, p.z], color: theme.edge, metal: 0.8, rough: 0.35 });
  solid.prism(0.99, 0.11, 8, { pos: [p.x, 0.545, p.z], rot: [0, Math.PI / 8, 0], color: theme.platform, metal: 0.75, rough: 0.38 });
  floor.prism(0.72, 0.03, 6, { pos: [p.x, 0.61, p.z], color: theme.platformTop, metal: 0.55, rough: 0.5 });
  floor.torus(0.6, 0.018, { pos: [p.x, 0.63, p.z], rot: [Math.PI / 2, 0, Math.PI / 6], color: theme.accent, em: 0.3, rs: 6, ts: 4 });
  floor.torus(0.24, 0.014, { pos: [p.x, 0.63, p.z], rot: [Math.PI / 2, 0, Math.PI / 6], color: theme.accent, em: 0.35, rs: 6, ts: 4 });
  // corner brackets mark a build site
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    solid.box(0.34, 0.035, 0.07, { pos: [p.x + sx * 0.66, 0.62, p.z + sz * 0.8], color: 0x35ffd0, em: 0.42 });
    solid.box(0.07, 0.035, 0.34, { pos: [p.x + sx * 0.8, 0.62, p.z + sz * 0.66], color: 0x35ffd0, em: 0.42 });
    solid.cyl(0.05, 0.05, 0.05, 8, { pos: [p.x + sx * 0.55, 0.62, p.z + sz * 0.55], color: 0x93a9d6, metal: 0.95, rough: 0.25 });
  }
  for (const [dx, dz] of DIRS) {
    const horiz = dz === 0;
    for (let k = -2; k <= 2; k++) {
      solid.box(horiz ? 0.025 : 0.11, 0.3, horiz ? 0.11 : 0.025, { pos: [p.x + dx * 0.885 + (horiz ? 0 : k * 0.22), 0.14, p.z + dz * 0.885 + (horiz ? k * 0.22 : 0)], color: 0x090f20, rough: 0.9 });
    }
    solid.box(horiz ? 0.02 : 1.3, 0.035, horiz ? 1.3 : 0.02, { pos: [p.x + dx * 0.89, 0.37, p.z + dz * 0.89], color: theme.accent, em: 0.45 });
    if (rng.next() < 0.3) solid.box(horiz ? 0.08 : 0.4, 0.14, horiz ? 0.4 : 0.08, { pos: [p.x + dx * 0.91, -0.05, p.z + dz * 0.91], color: theme.facility2, metal: 0.8, rough: 0.35 });
  }
  underside(solid, info, 0.22);
}

function padTile(solid, info) {
  const { p, theme } = info;
  solid.rbox(1.96, 0.28, 1.96, 0.05, { pos: [p.x, -0.17, p.z], color: theme.edge, metal: 0.7, rough: 0.5 });
  solid.box(1.7, 0.02, 1.7, { pos: [p.x, -0.02, p.z], color: theme.facility, metal: 0.5, rough: 0.65 });
  underside(solid, info, 0.22);
}

// ------------------------------------------------------------------ gaps
function gapEdges(grid, tiles, cb) {
  const set = new Set(tiles.map((t) => t.z * grid.W + t.x));
  for (const t of tiles) {
    DIRS.forEach(([dx, dz], d) => {
      const nx = t.x + dx, nz = t.z + dz;
      const inside = nx >= 0 && nz >= 0 && nx < grid.W && nz < grid.H && set.has(nz * grid.W + nx);
      if (!inside) cb(t, d, dx, dz);
    });
  }
}

function dataRiver(group, solid, grid, tiles, theme) {
  // flowing public traffic: one merged sheet, animated by world position
  const geos = [];
  for (const t of tiles) {
    const g = new THREE.PlaneGeometry(TILE, TILE);
    g.rotateX(-Math.PI / 2);
    g.translate(t.p.x, -0.36, t.p.z);
    geos.push(g);
  }
  // extend beyond the map so the stream reads as a river crossing the whole scene
  const rows = [...new Set(tiles.map((t) => t.z))].sort((a, b) => a - b);
  for (const z of rows) {
    for (const x of [-1, -2, -3, -4, grid.W, grid.W + 1, grid.W + 2, grid.W + 3]) {
      const p = tileWorld(grid, x, z);
      const g = new THREE.PlaneGeometry(TILE, TILE);
      g.rotateX(-Math.PI / 2);
      g.translate(p.x, -0.36, p.z);
      geos.push(g);
    }
  }
  const half = (grid.W / 2 + 4) * TILE;
  const zA = tileWorld(grid, 0, rows[0]).z - TILE / 2, zB = tileWorld(grid, 0, rows[rows.length - 1]).z + TILE / 2;
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: clock, uA: { value: new THREE.Color(0x2e1672) }, uB: { value: new THREE.Color(0x2fc4f0) }, uZ: { value: new THREE.Vector2(zA, zB) }, uHalf: { value: half } },
    transparent: true, depthWrite: false,
    vertexShader: `varying vec3 vP; void main(){ vP = (modelMatrix*vec4(position,1.0)).xyz; gl_Position = projectionMatrix*viewMatrix*vec4(vP,1.0); }`,
    fragmentShader: /* glsl */`
      uniform float uTime, uHalf; uniform vec3 uA, uB; uniform vec2 uZ; varying vec3 vP;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
      void main(){
        float across = clamp((vP.z - uZ.x)/(uZ.y - uZ.x), 0.0, 1.0);
        float lane = floor(vP.z * 4.0);
        float speed = 2.0 + h(vec2(lane, 3.0)) * 4.5;
        float x = vP.x + uTime * speed;
        float cell = floor(x * 1.4);
        float packet = step(0.7, h(vec2(cell, lane))) * smoothstep(0.0, 0.15, fract(x*1.4)) * smoothstep(1.0, 0.55, fract(x*1.4));
        float thin = smoothstep(0.5, 0.0, abs(fract(vP.z*4.0)-0.5)-0.18);
        float wave = 0.5 + 0.5*sin(vP.x*0.7 + uTime*1.4 + vP.z*1.9) * sin(vP.x*0.23 - uTime*0.6);
        float bank = smoothstep(0.0, 0.14, across) * smoothstep(1.0, 0.86, across);
        vec3 col = uA * (0.45 + 0.4*wave) + uB * packet * thin * 0.82 + uB * (1.0 - bank) * 0.45;
        float fade = smoothstep(uHalf, uHalf - 7.0, abs(vP.x));
        gl_FragColor = vec4(col, (0.78 + packet*0.2) * fade);
      }`,
  });
  const sheets = new THREE.Mesh(mergePlanes(geos), mat);
  sheets.renderOrder = 1;
  group.add(sheets);
  // channel walls and bed
  gapEdges(grid, tiles, (t, d, dx, dz) => {
    if (dz === 0) return;
    solid.box(TILE, 0.5, 0.12, { pos: [t.p.x, -0.45, t.p.z + dz * 1.0], color: theme.edge, metal: 0.7, rough: 0.45 });
    solid.box(TILE * 0.9, 0.05, 0.04, { pos: [t.p.x, -0.2, t.p.z + dz * 0.93], color: theme.accent, em: 1.1 });
  });
}

function mergePlanes(geos) {
  const pos = [], idx = [];
  let base = 0;
  for (const g of geos) {
    const p = g.attributes.position.array;
    for (let i = 0; i < p.length; i++) pos.push(p[i]);
    for (const i of g.index.array) idx.push(i + base);
    base += g.attributes.position.count;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setIndex(idx);
  return out;
}

function airGap(group, solid, grid, tiles, theme, dyn) {
  const xs = tiles.map((t) => t.p.x), zs = tiles.map((t) => t.p.z);
  const x0 = Math.min(...xs) - 1, x1 = Math.max(...xs) + 1, z0 = Math.min(...zs) - 1, z1 = Math.max(...zs) + 1;
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, w = x1 - x0, d = z1 - z0;
  // chasm walls with strata
  gapEdges(grid, tiles, (t, dir, dx, dz) => {
    const horiz = dz === 0;
    solid.box(horiz ? 0.18 : TILE, 3.4, horiz ? TILE : 0.18, { pos: [t.p.x + dx * 0.95, -2.0, t.p.z + dz * 0.95], color: 0x17110f, metal: 0.6, rough: 0.7 });
    for (let k = 0; k < 3; k++) {
      solid.box(horiz ? 0.05 : TILE * 0.94, 0.035, horiz ? TILE * 0.94 : 0.05, { pos: [t.p.x + dx * 0.85, -0.55 - k * 0.95, t.p.z + dz * 0.85], color: k === 0 ? 0xffa030 : 0xc2451a, em: k === 0 ? 1.0 : 0.6 });
    }
    // safety fence
    for (let k = -1; k <= 1; k += 2) {
      solid.cyl(0.035, 0.045, 0.5, 6, { pos: [t.p.x + dx * 0.9 + (horiz ? 0 : k * 0.5), 0.2, t.p.z + dz * 0.9 + (horiz ? k * 0.5 : 0)], color: 0x6b5a4a, metal: 0.8, rough: 0.4 });
      solid.sphere(0.055, { pos: [t.p.x + dx * 0.9 + (horiz ? 0 : k * 0.5), 0.47, t.p.z + dz * 0.9 + (horiz ? k * 0.5 : 0)], color: 0xff3b2f, em: 1.5 });
    }
    for (const y of [0.18, 0.34]) solid.box(horiz ? 0.025 : TILE, 0.025, horiz ? TILE : 0.025, { pos: [t.p.x + dx * 0.9, y, t.p.z + dz * 0.9], color: 0x8a7258, metal: 0.8, rough: 0.4 });
  });
  // a bottomless shaft: rings of light sinking into the dark
  const bed = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.ShaderMaterial({
    uniforms: { uTime: clock }, transparent: false,
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: /* glsl */`
      uniform float uTime; varying vec2 vUv;
      void main(){
        vec2 q = vUv - 0.5;
        float r = max(abs(q.x), abs(q.y)) * 2.0;
        float ring = 1.0 - smoothstep(0.02, 0.07, abs(fract(r * 4.0 + uTime * 0.22) - 0.5));
        float core = exp(-dot(q, q) * 26.0) * (0.85 + 0.15 * sin(uTime * 2.3));
        float spoke = (1.0 - smoothstep(0.004, 0.012, abs(abs(q.x) - abs(q.y)))) * r;
        vec3 col = vec3(0.012, 0.005, 0.005) + vec3(0.85, 0.3, 0.04) * (ring * r * 0.16 + core * 0.4 + spoke * 0.1);
        gl_FragColor = vec4(col, 1.0);
      }`,
  }));
  bed.rotation.x = -Math.PI / 2;
  bed.position.set(cx, -5.2, cz);
  group.add(bed);
  // Faraday frames stepping down into the gap (real depth, so they shift with the camera)
  [[-1.05, 0.9, 0.55], [-2.2, 1.9, 0.38], [-3.5, 2.9, 0.24]].forEach(([y, inset, em], k) => {
    const fw = w - inset * 2, fd = d - inset * 2;
    if (fw <= 1 || fd <= 1) return;
    for (const sz of [-1, 1]) solid.box(fw, 0.09, 0.09, { pos: [cx, y, cz + (sz * fd) / 2], color: 0xc96a22, metal: 0.8, rough: 0.35, em });
    for (const sx of [-1, 1]) solid.box(0.09, 0.09, fd, { pos: [cx + (sx * fw) / 2, y, cz], color: 0xc96a22, metal: 0.8, rough: 0.35, em });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      solid.box(0.14, 0.14, 0.14, { pos: [cx + (sx * fw) / 2, y, cz + (sz * fd) / 2], color: 0xff5a2a, em: 1.1 - k * 0.3 });
      solid.tube([[cx + (sx * fw) / 2, y, cz + (sz * fd) / 2], [cx + sx * (w / 2 - 0.15), y + 0.55, cz + sz * (d / 2 - 0.15)]], 0.03, { color: 0x4a3a30, metal: 0.9, rough: 0.4, rs: 4 });
    }
  });
  // isolated core column rising out of the dark, never reaching the deck
  solid.cyl(0.5, 0.8, 3.2, 8, { pos: [cx, -3.6, cz], color: 0x1d1512, metal: 0.85, rough: 0.4 });
  for (let k = 0; k < 4; k++) solid.torus(0.62 - k * 0.04, 0.045, { pos: [cx, -3.9 + k * 0.55, cz], rot: [Math.PI / 2, 0, 0], color: 0xff8a2a, em: 0.5 + k * 0.22, rs: 28 });
  solid.octa(0.42, { pos: [cx, -1.55, cz], color: 0xffa03a, em: 1.0, metal: 0.4, rough: 0.2 });
  const halo = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.025, 4, 48), makeGlow(0xff9a3a, { opacity: 0.7 }));
  halo.position.set(cx, -1.55, cz);
  group.add(halo);
  dyn.push((dt, t) => { halo.rotation.set(Math.PI / 2 + Math.sin(t * 0.7) * 0.5, t * 0.9, 0); });
  // hazard striping around the rim
  gapEdges(grid, tiles, (t, dir, dx, dz) => {
    const horiz = dz === 0;
    for (let k = 0; k < 6; k++) {
      const o = -0.83 + k * 0.333;
      solid.box(horiz ? 0.1 : 0.17, 0.02, horiz ? 0.17 : 0.1, { pos: [t.p.x + dx * 0.96 + (horiz ? 0 : o), 0.012, t.p.z + dz * 0.96 + (horiz ? o : 0)], color: k % 2 ? 0x15100c : 0xffb21f, em: k % 2 ? 0 : 0.35, rough: 0.6 });
    }
  });
  // electric arcs leaping between the banks
  const arcRng = new RNG(5);
  const arcs = [];
  for (let k = 0; k < 4; k++) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(17 * 3), 3));
    const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: k % 2 ? 0x9fd8ff : 0xffc08a, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, toneMapped: false }));
    line.frustumCulled = false;
    group.add(line);
    arcs.push({ line, t: 0, life: 0, offset: k * 0.7 });
  }
  let lastStep = -1;
  dyn.push((dt, t) => {
    const step = Math.floor(t * 14);
    if (step === lastStep) return;
    lastStep = step;
    arcs.forEach((a, k) => {
      const cycle = (t + a.offset) % 2.8;
      a.line.visible = cycle < 0.35;
      if (!a.line.visible) return;
      arcRng.s = (step * 31 + k * 977) >>> 0 || 1;
      const seed = new RNG(Math.floor((t + a.offset) / 2.8) * 13 + k + 1);
      const zz = seed.range(z0 + 0.6, z1 - 0.6);
      const zz2 = zz + seed.range(-2.4, 2.4);
      const arr = a.line.geometry.attributes.position.array;
      for (let i = 0; i <= 16; i++) {
        const u = i / 16;
        const j = i === 0 || i === 16 ? 0 : 1;
        arr[i * 3] = x0 + 0.15 + (w - 0.3) * u + j * arcRng.range(-0.25, 0.25);
        arr[i * 3 + 1] = -0.25 - Math.sin(u * Math.PI) * 0.7 + j * arcRng.range(-0.3, 0.3);
        arr[i * 3 + 2] = zz + (zz2 - zz) * u + j * arcRng.range(-0.3, 0.3);
      }
      a.line.geometry.attributes.position.needsUpdate = true;
    });
  });
}
