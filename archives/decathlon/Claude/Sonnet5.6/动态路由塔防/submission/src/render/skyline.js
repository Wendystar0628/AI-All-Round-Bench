// Large neighbouring installations that give each network its own silhouette:
// office towers for the enterprise LAN, dishes and masts for the backbone,
// cooling towers and tank farms for the control network.
import * as THREE from 'three';
import { Builder } from './geo.js';
import { RNG } from '../sim/rng.js';
import { makeUber } from './materials.js';
import { THEMES } from './themes.js';

/** Fixed sites around the board; all sit behind or beside it so nothing is hidden. */
function sites(halfW, halfH) {
  return [
    { x: -halfW - 11, z: -halfH - 5, y: -4.5, ry: 0.5 },
    { x: -halfW * 0.55, z: -halfH - 11.5, y: -7, ry: 0.15 },
    { x: halfW * 0.45, z: -halfH - 12, y: -7, ry: -0.2 },
    { x: halfW + 11, z: -halfH - 6, y: -4.5, ry: -0.5 },
    { x: halfW + 17, z: 2, y: -6, ry: -1.0 },
    { x: -halfW - 17, z: 3, y: -6, ry: 1.0 },
  ];
}

export function buildSkyline(map, halfW, halfH) {
  const theme = THEMES[map.theme];
  const group = new THREE.Group();
  const rng = new RNG(777 + map.index * 31);
  const mat = makeUber({ grime: 0.2, emBoost: 1.7 });
  const dyn = [];
  const b = new Builder();
  const spots = sites(halfW, halfH);
  const kinds = {
    enterprise: [officeTowers, serverHall, officeTowers, wifiMast, serverHall, officeTowers],
    backbone: [dishStation, cellMast, dishStation, fibreHub, cellMast, dishStation],
    industrial: [coolingTower, tankFarm, coolingTower, flareStack, tankFarm, coolingTower],
  }[map.theme];
  spots.forEach((s, i) => {
    slab(b, s, theme);
    b.group({ pos: [s.x, s.y, s.z], rot: [0, s.ry, 0] }, () => kinds[i](b, { theme, rng, group, dyn, site: s }));
  });
  const m = b.mesh(mat, { cast: false, receive: false });
  group.add(m);
  return { group, spots, update(dt, t) { for (const f of dyn) f(dt, t); } };
}

function slab(b, s, theme) {
  b.rbox(8.4, 0.6, 7.2, 0.2, { pos: [s.x, s.y - 0.34, s.z], color: theme.edge, metal: 0.75, rough: 0.45 });
  b.box(7.9, 0.06, 6.7, { pos: [s.x, s.y - 0.01, s.z], color: theme.facility, metal: 0.55, rough: 0.65 });
  b.box(6.8, 0.08, 0.06, { pos: [s.x, s.y - 0.4, s.z + 3.62], color: theme.under, em: 1.1 });
  b.cyl(1.3, 0.25, 2.4, 8, { pos: [s.x, s.y - 1.9, s.z], color: theme.edge, metal: 0.8, rough: 0.45 });
  b.cyl(0.32, 0.32, 0.1, 8, { pos: [s.x, s.y - 3.15, s.z], color: theme.under, em: 2 });
}

/** World position of a point given in a site's local frame. */
function local(site, x, y, z) {
  const c = Math.cos(site.ry), s = Math.sin(site.ry);
  return new THREE.Vector3(site.x + x * c + z * s, site.y + y, site.z - x * s + z * c);
}

function beacon(ctx, x, y, z, color, rate = 2.4) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), new THREE.MeshBasicMaterial({ color, toneMapped: false }));
  m.position.copy(local(ctx.site, x, y, z));
  ctx.group.add(m);
  const off = ctx.rng.range(0, 6);
  ctx.dyn.push((dt, t) => { m.visible = Math.sin(t * rate + off) > 0.1; });
}

function officeTowers(b, ctx) {
  const { theme, rng } = ctx;
  for (const [x, z, w, h] of [[-2.2, -0.8, 2.3, rng.range(6, 8.5)], [0.8, 0.6, 2.0, rng.range(3.6, 5.2)], [2.7, -1.4, 1.5, rng.range(5, 6.4)]]) {
    b.rbox(w, h, w * 0.82, 0.07, { pos: [x, h / 2, z], color: theme.facility, metal: 0.8, rough: 0.3 });
    const floors = Math.floor((h - 0.6) / 0.52);
    const cols = Math.floor(w / 0.34);
    for (let f = 0; f < floors; f++) {
      const y = 0.55 + f * 0.52;
      b.box(w + 0.04, 0.05, w * 0.82 + 0.04, { pos: [x, y - 0.26, z], color: theme.facility2, metal: 0.85, rough: 0.3 });
      for (let c = 0; c < cols; c++) {
        const lit = rng.next();
        if (lit < 0.42) continue;
        b.box(0.2, 0.24, 0.02, { pos: [x - w / 2 + 0.24 + c * 0.34, y, z + (w * 0.82) / 2 + 0.012], color: lit > 0.9 ? theme.warm : 0x6fc8ff, em: lit > 0.9 ? 0.85 : 0.55 });
      }
    }
    b.box(w * 0.5, 0.3, w * 0.4, { pos: [x, h + 0.15, z], color: theme.facility2, metal: 0.85, rough: 0.35 });
    b.cyl(0.03, 0.05, 1.1, 5, { pos: [x + w * 0.2, h + 0.8, z], color: theme.facility2, metal: 0.9 });
    beacon(ctx, x + w * 0.2, h + 1.4, z, 0xff4a5a);
  }
}

function serverHall(b, ctx) {
  const { theme, rng } = ctx;
  b.rbox(6.4, 1.5, 3.4, 0.12, { pos: [0, 0.75, -0.6], color: theme.facility, metal: 0.75, rough: 0.38 });
  for (let k = 0; k < 4; k++) {
    b.cyl(0.42, 0.42, 3.4, 12, { pos: [-2.25 + k * 1.5, 1.5, -0.6], rot: [Math.PI / 2, 0, 0], color: theme.facility2, metal: 0.85, rough: 0.3 });
    b.torus(0.3, 0.035, { pos: [-2.25 + k * 1.5, 1.95, 0.2], rot: [Math.PI / 2, 0, 0], color: theme.accent, em: 0.8, rs: 20 });
  }
  for (let c = 0; c < 17; c++) {
    b.box(0.12, 0.7, 0.04, { pos: [-2.85 + c * 0.357, 0.7, 1.12], color: rng.next() < 0.3 ? theme.led : 0x2a6adf, em: rng.range(0.4, 0.9) });
  }
  b.box(6.5, 0.07, 3.5, { pos: [0, 1.53, -0.6], color: theme.facility2, metal: 0.9, rough: 0.3 });
  for (const x of [-2.6, 2.6]) b.tube([[x, 0.2, 1.3], [x, 0.2, 2.4], [x * 0.3, 0.12, 2.9]], 0.11, { color: 0x2f6bff, rough: 0.55 });
}

function wifiMast(b, ctx) {
  const { theme } = ctx;
  lattice(b, ctx, 0, 0, 7.4, 1.5);
  for (const [y, r] of [[5.4, 1.0], [6.4, 0.75], [7.3, 0.5]]) {
    b.torus(r, 0.045, { pos: [0, y, 0], rot: [Math.PI / 2, 0, 0], color: theme.accent, em: 0.9, rs: 28 });
  }
  for (const x of [-2.6, 2.4]) {
    b.rbox(1.3, 0.9, 1.3, 0.08, { pos: [x, 0.45, 0.8], color: theme.facility2, metal: 0.8, rough: 0.35 });
    b.box(0.9, 0.08, 0.02, { pos: [x, 0.55, 1.47], color: theme.led, em: 1.1 });
  }
  beacon(ctx, 0, 7.75, 0, 0xff4a5a);
}

function lattice(b, ctx, x, z, h, base) {
  const { theme } = ctx;
  const top = base * 0.22;
  const at = (sx, sz, u) => { const r = base + (top - base) * u; return [x + sx * r * 0.5, h * u, z + sz * r * 0.5]; };
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  for (const [sx, sz] of corners) b.tube([at(sx, sz, 0), at(sx, sz, 0.5), at(sx, sz, 1)], 0.055, { color: theme.facility2, metal: 0.9, rough: 0.35, rs: 4 });
  const n = 6;
  for (let k = 0; k < n; k++) {
    for (let i = 0; i < 4; i++) {
      const [ax, az] = corners[i], [bx, bz] = corners[(i + 1) % 4];
      b.tube([at(ax, az, k / n), at(bx, bz, (k + 1) / n)], 0.025, { color: theme.facility2, metal: 0.9, rough: 0.4, rs: 3, seg: 2 });
      b.tube([at(ax, az, (k + 1) / n), at(bx, bz, (k + 1) / n)], 0.025, { color: theme.facility2, metal: 0.9, rough: 0.4, rs: 3, seg: 2 });
    }
  }
}

function dishStation(b, ctx) {
  const { theme, rng } = ctx;
  b.rbox(2.4, 1.0, 2.0, 0.1, { pos: [-2.2, 0.5, -0.8], color: theme.facility, metal: 0.75, rough: 0.38 });
  b.box(1.8, 0.1, 0.02, { pos: [-2.2, 0.62, 0.21], color: theme.led, em: 1.0 });
  for (const [x, z, R, tilt] of [[1.0, 0, 2.3, -0.75], [-2.4, 1.5, 0.95, -0.6]]) {
    const yaw = rng.range(-0.4, 0.4);
    b.cyl(R * 0.14, R * 0.22, R * 1.05, 10, { pos: [x, R * 0.52, z], color: theme.facility2, metal: 0.85, rough: 0.3 });
    b.group({ pos: [x, R * 1.2, z], rot: [-tilt, yaw, 0] }, () => {
      const prof = [];
      for (let i = 0; i <= 8; i++) { const r = (i / 8) * R; prof.push([Math.max(0.001, r), (r * r) / (R * 2.6)]); }
      for (let i = 8; i >= 0; i--) { const r = (i / 8) * R; prof.push([Math.max(0.001, r), (r * r) / (R * 2.6) - 0.09]); }
      b.lathe(prof, 30, { color: 0x4a4384, metal: 0.55, rough: 0.6 });
      for (const q of [0.4, 0.7]) b.torus(R * q, 0.022, { pos: [0, (R * q * q) / 2.6 + 0.02, 0], rot: [Math.PI / 2, 0, 0], color: 0x8b7dff, em: 0.45, rs: 36 });
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        b.tube([[0, 0.03, 0], [Math.cos(a) * R * 0.5, R * 0.11, Math.sin(a) * R * 0.5], [Math.cos(a) * R * 0.98, R / 2.6, Math.sin(a) * R * 0.98]], 0.018, { color: 0x9a92d0, metal: 0.8, rough: 0.4, rs: 3 });
      }
      b.torus(R, 0.05, { pos: [0, R / 2.6, 0], rot: [Math.PI / 2, 0, 0], color: theme.accent, em: 0.9, rs: 40 });
      for (let k = 0; k < 3; k++) {
        const a = (k / 3) * Math.PI * 2;
        b.tube([[Math.cos(a) * R * 0.85, R * 0.28, Math.sin(a) * R * 0.85], [0, R * 0.95, 0]], 0.035, { color: theme.facility2, metal: 0.9, rs: 4, seg: 2 });
      }
      b.cyl(0.1, 0.16, 0.3, 8, { pos: [0, R * 0.95, 0], color: 0x66f0ff, em: 1.3 });
    });
  }
}

function cellMast(b, ctx) {
  const { theme } = ctx;
  lattice(b, ctx, 0, 0, 9.2, 2.0);
  for (const y of [7.4, 8.7]) {
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2;
      b.rbox(0.34, 1.1, 0.14, 0.04, { pos: [Math.cos(a) * 0.75, y, Math.sin(a) * 0.75], rot: [0, -a + Math.PI / 2, 0], color: 0xd4cff5, metal: 0.45, rough: 0.35 });
      b.tube([[0, y, 0], [Math.cos(a) * 0.72, y, Math.sin(a) * 0.72]], 0.035, { color: theme.facility2, metal: 0.9, rs: 4, seg: 2 });
    }
  }
  b.rbox(1.5, 1.0, 1.2, 0.08, { pos: [2.3, 0.5, 0.9], color: theme.facility2, metal: 0.8, rough: 0.35 });
  b.box(1.0, 0.09, 0.02, { pos: [2.3, 0.65, 1.51], color: theme.led, em: 1.1 });
  beacon(ctx, 0, 9.45, 0, 0xff4a7a);
}

function fibreHub(b, ctx) {
  const { theme, rng } = ctx;
  b.cyl(2.2, 2.5, 1.0, 8, { pos: [0, 0.5, 0], color: theme.facility, metal: 0.8, rough: 0.35, flat: true });
  b.cyl(1.3, 1.6, 2.2, 8, { pos: [0, 1.9, 0], color: theme.facility2, metal: 0.8, rough: 0.3, flat: true });
  for (let k = 0; k < 4; k++) b.torus(1.55 - k * 0.09, 0.06, { pos: [0, 1.25 + k * 0.52, 0], rot: [Math.PI / 2, 0, 0], color: k % 2 ? theme.accent : 0x66f0ff, em: 0.9, rs: 36 });
  for (let k = 0; k < 7; k++) {
    const a = (k / 7) * Math.PI * 2 + 0.3;
    b.tube([[Math.cos(a) * 1.4, 2.6, Math.sin(a) * 1.4], [Math.cos(a) * 3.0, 2.0 + rng.range(-0.3, 0.6), Math.sin(a) * 3.0], [Math.cos(a) * 3.8, 0.1, Math.sin(a) * 3.3]], 0.07, { color: k % 2 ? 0x8b5cff : 0x38c8ff, em: 0.45, rough: 0.5 });
  }
  b.cone(0.5, 1.2, 8, { pos: [0, 3.6, 0], color: theme.accent, em: 0.8 });
  beacon(ctx, 0, 4.35, 0, 0x8ae8ff, 3.2);
}

function puffs(ctx, x, y, z, color, count, rise, size, opacity) {
  const tex = softDot();
  const origin = local(ctx.site, x, y, z);
  const list = [];
  for (let i = 0; i < count; i++) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color, transparent: true, opacity: 0, depthWrite: false }));
    ctx.group.add(sp);
    list.push({ sp, o: i / count, j: ctx.rng.range(-1, 1), k: ctx.rng.range(-1, 1) });
  }
  ctx.dyn.push((dt, t) => {
    for (const p of list) {
      const u = (p.o + t * 0.09) % 1;
      p.sp.position.set(origin.x + p.j * u * 1.4 + u * u * 1.8, origin.y + u * rise, origin.z + p.k * u * 1.2);
      p.sp.scale.setScalar(size * (0.45 + u * 1.3));
      p.sp.material.opacity = opacity * Math.sin(Math.PI * u);
    }
  });
}

let dot = null;
function softDot() {
  if (dot) return dot;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,0.9)');
  gr.addColorStop(0.55, 'rgba(255,255,255,0.35)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  dot = new THREE.CanvasTexture(c);
  dot.colorSpace = THREE.SRGBColorSpace;
  return dot;
}

function coolingTower(b, ctx) {
  const { theme } = ctx;
  const prof = [[2.7, 0], [2.25, 1.4], [1.85, 3.0], [1.72, 4.2], [1.85, 5.2], [2.05, 6.0], [1.86, 6.0], [1.62, 4.6]];
  b.lathe(prof, 28, { color: 0x6d5d50, metal: 0.25, rough: 0.8 });
  for (const [y, r, c, em] of [[5.9, 2.06, 0xff9a2a, 0.9], [4.2, 1.75, theme.facility2, 0], [1.4, 2.28, theme.facility2, 0]]) {
    b.torus(r, 0.07, { pos: [0, y, 0], rot: [Math.PI / 2, 0, 0], color: c, em, metal: 0.8, rs: 40 });
  }
  for (let k = 0; k < 10; k++) {
    const a = (k / 10) * Math.PI * 2;
    b.box(0.22, 0.5, 0.06, { pos: [Math.cos(a) * 2.62, 0.3, Math.sin(a) * 2.62], rot: [0, -a + Math.PI / 2, 0], color: 0xffa640, em: 0.55 });
  }
  b.tube([[2.3, 0.5, 0], [3.3, 0.5, 0.6], [3.6, 0.1, 2.0]], 0.22, { color: theme.facility2, metal: 0.85, rough: 0.35 });
  for (let k = 0; k < 3; k++) beacon(ctx, Math.cos(k * 2.1) * 2.06, 6.15, Math.sin(k * 2.1) * 2.06, 0xff3b2f);
  puffs(ctx, 0, 5.8, 0, 0xb9a699, 9, 4.6, 2.9, 0.2);
}

function tankFarm(b, ctx) {
  const { theme } = ctx;
  for (const [x, z, r] of [[-2.0, -0.6, 1.35], [1.4, -1.0, 1.55]]) {
    b.sphere(r, { pos: [x, r + 0.55, z], color: 0x8a7865, metal: 0.65, rough: 0.35, ws: 24, hs: 16 });
    b.torus(r * 1.005, 0.06, { pos: [x, r + 0.55, z], rot: [Math.PI / 2, 0, 0], color: theme.accent, em: 0.7, rs: 40 });
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      b.cyl(0.08, 0.1, r + 0.55, 6, { pos: [x + Math.cos(a) * r * 0.85, (r + 0.55) / 2, z + Math.sin(a) * r * 0.85], color: theme.facility2, metal: 0.85, rough: 0.35 });
    }
    b.cyl(0.14, 0.14, 0.34, 8, { pos: [x, r * 2 + 0.65, z], color: theme.facility2, metal: 0.9 });
  }
  for (let k = 0; k < 3; k++) {
    const x = -2.4 + k * 2.3;
    b.cyl(0.55, 0.55, 2.2, 16, { pos: [x, 1.1, 2.0], color: theme.facility2, metal: 0.8, rough: 0.35 });
    b.dome(0.55, { pos: [x, 2.2, 2.0], color: theme.facility, metal: 0.85, rough: 0.3 });
    b.box(0.08, 1.4, 0.04, { pos: [x, 1.1, 2.56], color: 0xffd24a, em: 0.8 });
  }
  for (const y of [0.45, 0.8]) b.tube([[-3.6, y, 1.0], [0, y, 0.9], [3.6, y, 1.2]], 0.11, { color: y < 0.6 ? 0xb8641f : 0x7a6a5a, metal: 0.75, rough: 0.4 });
}

function flareStack(b, ctx) {
  const { theme } = ctx;
  b.cyl(0.24, 0.36, 8.2, 12, { pos: [0, 4.1, 0], color: theme.facility2, metal: 0.85, rough: 0.35 });
  for (const y of [2.0, 4.4, 6.8]) b.torus(0.46, 0.05, { pos: [0, y, 0], rot: [Math.PI / 2, 0, 0], color: 0xffb648, em: 0.5, rs: 24 });
  lattice(b, ctx, 0, 0, 6.6, 1.8);
  b.cyl(0.36, 0.26, 0.4, 12, { pos: [0, 8.35, 0], color: theme.facility, metal: 0.9, rough: 0.3 });
  for (const x of [-2.6, 2.5]) {
    b.cyl(0.8, 0.8, 1.6, 18, { pos: [x, 0.8, 0.9], color: theme.facility2, metal: 0.75, rough: 0.4 });
    b.torus(0.81, 0.04, { pos: [x, 1.2, 0.9], rot: [Math.PI / 2, 0, 0], color: theme.accent, em: 0.7, rs: 30 });
  }
  b.tube([[-2.6, 1.7, 0.9], [-1.2, 2.3, 0.4], [-0.25, 2.3, 0]], 0.1, { color: 0xb8641f, metal: 0.75, rough: 0.4 });
  b.tube([[2.5, 1.7, 0.9], [1.2, 2.0, 0.4], [0.25, 2.0, 0]], 0.1, { color: 0x7a6a5a, metal: 0.75, rough: 0.4 });
  // the flame itself
  const flames = [0xff6a1a, 0xffa23a, 0xffe08a].map((c, i) => {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: softDot(), color: c, transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
    sp.position.copy(local(ctx.site, 0, 8.9 - i * 0.14, 0));
    ctx.group.add(sp);
    return { sp, i };
  });
  ctx.dyn.push((dt, t) => {
    for (const f of flames) {
      const k = 1 + Math.sin(t * (9 + f.i * 4) + f.i) * 0.14 + Math.sin(t * 23 + f.i * 2) * 0.07;
      f.sp.scale.set((1.9 - f.i * 0.55) * k, (2.7 - f.i * 0.75) * k, 1);
    }
  });
}
