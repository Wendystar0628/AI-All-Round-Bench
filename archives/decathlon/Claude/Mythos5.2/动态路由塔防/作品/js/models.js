// 程序化建模：塔、敌人、Boss
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const M = {};
function mat(key, f) { if (!M[key]) M[key] = f(); return M[key]; }
export const mats = {
  shell: () => mat('shell', () => new THREE.MeshStandardMaterial({ color: 0xaab8c8, metalness: 0.5, roughness: 0.38 })),
  dark: () => mat('dark', () => new THREE.MeshStandardMaterial({ color: 0x2a3442, metalness: 0.7, roughness: 0.45 })),
  steel: () => mat('steel', () => new THREE.MeshStandardMaterial({ color: 0x8a98a8, metalness: 0.85, roughness: 0.28 })),
  glow: (c) => mat('g' + c, () => new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.6, roughness: 0.4 })),
  soft: (c, o = 0.35) => mat('s' + c + o, () => new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.4, transparent: true, opacity: o, depthWrite: false, roughness: 0.2 })),
  body: (c, r = 0.45, m = 0.2) => mat('b' + c + r + m, () => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m })),
  ebody: (c, r = 0.45, m = 0.2) => mat('e' + c + r + m, () => new THREE.MeshStandardMaterial({ color: c, roughness: Math.min(r, 0.38), metalness: Math.max(m, 0.25), emissive: c, emissiveIntensity: 0.16 })),
  wire: (c) => mat('w' + c, () => new THREE.MeshBasicMaterial({ color: c, wireframe: true, transparent: true, opacity: 0.9 })),
};
const GEO = {}; const box = (w, h, d, m) => { const mn = Math.min(w, h, d); const k = w + ',' + h + ',' + d; if (!GEO[k]) GEO[k] = mn >= 0.05 ? new RoundedBoxGeometry(w, h, d, 2, mn * 0.22) : new THREE.BoxGeometry(w, h, d); return new THREE.Mesh(GEO[k], m); };
const cyl = (rt, rb, h, m, s = 16) => new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, s), m);
const sph = (r, m, s = 16) => new THREE.Mesh(new THREE.SphereGeometry(r, s, s * 0.75 | 0), m);
function shadow(g) { g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } }); return g; }
const at = (o, x, y, z) => { o.position.set(x, y, z); return o; };

// ---------- 塔 ----------
export function buildTower(t) {
  const g = new THREE.Group(); const p = {}; g.userData.parts = p;
  const L2 = t.level >= 2, br = t.branch;
  const base = cyl(0.42, 0.46, 0.1, mats.dark(), 6); base.position.y = 0.05; g.add(base);
  const ringC = { firewall: 0x5cf2ff, honeypot: 0xffc94a, gate: 0x7aa8ff, interceptor: 0x8ef0ff, sandbox: 0xc8a0ff, repair: 0x6dffa8 }[t.type];
  const trim = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.018, 6, 6), mats.glow(ringC)); trim.rotation.x = Math.PI / 2; trim.rotation.z = Math.PI / 6; trim.position.y = 0.1; g.add(trim);
  if (t.type !== 'gate' && t.type !== 'firewall') { const pl = cyl(0.3, 0.36, 0.07, mats.steel(), 6); pl.rotation.y = Math.PI / 6; pl.position.y = 0.135; g.add(pl); }
  for (let k = 0; k < 3; k++) { const a = k / 3 * Math.PI * 2 + 0.5; const led = box(0.05, 0.025, 0.025, mats.glow(ringC)); led.position.set(Math.cos(a) * 0.43, 0.075, Math.sin(a) * 0.43); led.rotation.y = -a; g.add(led); }
  if (t.type === 'firewall') {
    const rows = L2 ? 4 : 3; const wall = new THREE.Group(); p.wall = wall;
    for (let r = 0; r < rows; r++) for (let k = 0; k < 3; k++) {
      const off = r % 2 ? 0.12 : 0; const b = box(0.22, 0.13, 0.26, r % 2 ? mats.shell() : mats.steel());
      b.position.set(-0.24 + k * 0.24 + off - (k === 2 && off ? 0.48 : 0), 0.17 + r * 0.14, 0); wall.add(b);
    }
    const top = new THREE.Group(); p.flames = [];
    for (let k = 0; k < 5; k++) { const f = box(0.06, 0.16, 0.06, mats.glow(L2 ? 0xff8a3c : 0x5cf2ff)); f.position.set(-0.28 + k * 0.14, 0.2 + rows * 0.14, 0); top.add(f); p.flames.push(f); }
    wall.add(top);
    if (L2) { for (const s of [-1, 1]) { const b = box(0.1, 0.55, 0.36, mats.dark()); b.position.set(s * 0.4, 0.38, 0); wall.add(b); const sp = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.18, 4), mats.glow(0xff8a3c)); sp.position.set(s * 0.4, 0.74, 0); wall.add(sp); } }
    const panel = box(0.5, 0.06, 0.02, mats.glow(0x5cf2ff)); panel.position.set(0, 0.22, 0.14); wall.add(panel);
    g.add(wall);
  } else if (t.type === 'honeypot') {
    const pts = []; for (let i = 0; i <= 12; i++) { const v = i / 12; pts.push(new THREE.Vector2(0.12 + Math.sin(v * Math.PI) * 0.22 + (v > 0.85 ? 0.03 : 0), v * 0.5)); }
    const pot = new THREE.Mesh(new THREE.LatheGeometry(pts, 20), mats.body(0xc89020, 0.35, 0.6)); pot.position.y = 0.1; g.add(pot);
    const honey = sph(0.2, mats.glow(0xffc94a)); honey.position.y = 0.34; honey.scale.y = 0.7; g.add(honey); p.honey = honey;
    const lid = new THREE.Group(); const ld = cyl(0.17, 0.2, 0.06, mats.body(0x8a5a10, 0.3, 0.7), 20); lid.add(ld); const knob = sph(0.05, mats.glow(0xffe08a)); knob.position.y = 0.06; lid.add(knob); lid.position.y = 0.64; g.add(lid); p.lid = lid;
    const orb = new THREE.Group(); p.orb = orb; g.add(orb);
    for (let k = 0; k < 3; k++) { const pk = box(0.08, 0.08, 0.08, mats.glow(0xfff0b0)); pk.position.set(Math.cos(k * 2.1) * 0.42, 0.5, Math.sin(k * 2.1) * 0.42); orb.add(pk); }
    if (br === 'A') for (let k = 0; k < 3; k++) { const m = box(0.03, 0.34, 0.22, mats.body(0xd8f4ff, 0.05, 1)); m.position.set(Math.cos(k * 2.1 + 1) * 0.5, 0.45, Math.sin(k * 2.1 + 1) * 0.5); m.rotation.y = -(k * 2.1 + 1); orb.add(m); }
    if (br === 'B') for (let k = 0; k < 8; k++) { const s = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.22, 4), mats.glow(0xff5a3c)); const a = k / 8 * Math.PI * 2; s.position.set(Math.cos(a) * 0.32, 0.3, Math.sin(a) * 0.32); s.rotation.z = -Math.cos(a) * 1.2; s.rotation.x = Math.sin(a) * 1.2; g.add(s); }
  } else if (t.type === 'gate') {
    for (const s of [-1, 1]) { const pl = box(0.14, L2 ? 0.9 : 0.75, 0.3, mats.shell()); pl.position.set(s * 0.34, (L2 ? 0.45 : 0.38) + 0.05, 0); g.add(pl); const cap = box(0.18, 0.05, 0.34, mats.glow(0x7aa8ff)); cap.position.set(s * 0.34, (L2 ? 0.92 : 0.78), 0); g.add(cap); }
    p.bars = [];
    for (let k = 0; k < (L2 ? 4 : 3); k++) { const b = box(0.56, 0.06, 0.06, mats.glow(0x7aa8ff)); b.position.set(0, 0.22 + k * 0.17, 0); g.add(b); p.bars.push(b); }
    const lock = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.025, 8, 16, Math.PI), mats.glow(0xbfe0ff)); lock.position.set(0, L2 ? 1.08 : 0.95, 0); g.add(lock); p.lock = lock;
    const lb = box(0.2, 0.15, 0.06, mats.glow(0xbfe0ff)); lb.position.set(0, -0.08, 0); lock.add(lb);
    if (L2) { const sh = box(0.6, 0.6, 0.02, mats.soft(0x7aa8ff, 0.25)); sh.position.set(0, 0.5, 0.18); g.add(sh); }
  } else if (t.type === 'interceptor') {
    const col = cyl(0.16, 0.22, 0.3, mats.steel(), 12); col.position.y = 0.25; g.add(col);
    const head = new THREE.Group(); head.position.y = 0.45; g.add(head); p.head = head;
    const hb = box(0.34, 0.2, 0.3, mats.shell()); head.add(hb);
    const eye = box(0.04, 0.06, 0.18, mats.glow(0x8ef0ff)); eye.position.set(0.17, 0.04, 0); head.add(eye);
    for (const s of [-1, 1]) { const arm = box(0.3, 0.16, 0.04, mats.dark()); arm.position.set(-0.02, 0.0, s * 0.17); head.add(arm); const vent = box(0.12, 0.02, 0.045, mats.glow(0x8ef0ff)); vent.position.set(-0.08, 0.04, s * 0.172); head.add(vent); }
    const ant = cyl(0.008, 0.008, 0.18, mats.steel(), 4); ant.position.set(-0.12, 0.18, 0.08); head.add(ant); const tip = sph(0.02, mats.glow(0xff5060), 6); tip.position.set(-0.12, 0.27, 0.08); head.add(tip);
    const barrel = new THREE.Group(); head.add(barrel); p.barrel = barrel;
    if (br === 'A') { const r = box(0.7, 0.06, 0.1, mats.dark()); r.position.x = 0.45; barrel.add(r); for (let k = 0; k < 4; k++) { const c = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.02, 6, 12), mats.glow(0x8ef0ff)); c.rotation.y = Math.PI / 2; c.position.x = 0.25 + k * 0.14; barrel.add(c); } }
    else if (br === 'B') { const d = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2.6), mats.body(0xe0f0ff, 0.2, 0.7)); d.rotation.z = -Math.PI / 2; d.position.x = 0.32; d.material.side = THREE.DoubleSide; barrel.add(d); const a = cyl(0.015, 0.015, 0.3, mats.glow(0xd36bff), 6); a.rotation.z = Math.PI / 2; a.position.x = 0.36; barrel.add(a); const tip = sph(0.04, mats.glow(0xd36bff)); tip.position.x = 0.5; barrel.add(tip); }
    else for (const s of [-1, 1]) { const b = cyl(0.035, 0.035, 0.45, mats.dark(), 8); b.rotation.z = Math.PI / 2; b.position.set(0.32, 0, s * 0.07); barrel.add(b); const m = cyl(0.045, 0.045, 0.05, mats.glow(0x8ef0ff), 8); m.rotation.z = Math.PI / 2; m.position.set(0.54, 0, s * 0.07); barrel.add(m); }
    if (L2) { const fin = box(0.2, 0.18, 0.02, mats.glow(br === 'B' ? 0xd36bff : 0x8ef0ff)); fin.position.set(-0.1, 0.18, 0); head.add(fin); }
  } else if (t.type === 'sandbox') {
    const ped = cyl(0.25, 0.32, 0.18, mats.steel(), 8); ped.position.y = 0.17; g.add(ped);
    const cage = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.5), mats.wire(0xc8a0ff)); cage.position.y = 0.6; g.add(cage); p.cage = cage;
    const frame = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(0.56, 0.56, 0.56)), new THREE.LineBasicMaterial({ color: 0xe8d8ff })); cage.add(frame);
    if (L2) { const c2 = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(0.76, 0.76, 0.76)), new THREE.LineBasicMaterial({ color: 0xc8a0ff })); c2.position.y = 0.6; g.add(c2); p.cage2 = c2; }
    const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.13, 0), mats.glow(0xc8a0ff)); core.position.y = 0.6; g.add(core); p.core = core;
  } else if (t.type === 'repair') {
    for (let k = 0; k < 3; k++) { const a = k / 3 * Math.PI * 2; const leg = cyl(0.02, 0.03, 0.62, mats.steel(), 6); leg.position.set(Math.cos(a) * 0.14, 0.42, Math.sin(a) * 0.14); leg.rotation.z = Math.cos(a) * 0.28; leg.rotation.x = -Math.sin(a) * 0.28; g.add(leg); }
    const pod = new THREE.Mesh(new THREE.CapsuleGeometry(0.09, 0.22, 4, 12), mats.shell()); pod.position.y = 0.5; g.add(pod); const band = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.015, 6, 16), mats.glow(0x6dffa8)); band.rotation.x = Math.PI / 2; band.position.y = 0.5; g.add(band);
    const cross = new THREE.Group(); cross.position.y = 0.82; g.add(cross); p.cross = cross;
    cross.add(box(0.3, 0.09, 0.09, mats.glow(0x6dffa8))); cross.add(box(0.09, 0.3, 0.09, mats.glow(0x6dffa8)));
    p.rings = [];
    for (let k = 0; k < (L2 ? 2 : 1); k++) { const r = new THREE.Mesh(new THREE.TorusGeometry(0.3 + k * 0.1, 0.015, 6, 32), mats.glow(0x6dffa8)); r.position.y = 0.55 + k * 0.1; g.add(r); p.rings.push(r); }
  }
  return shadow(g);
}

// ---------- 敌人 ----------
const shell = (c, r = 0.3, m = 0.6) => mat('sh' + c + '_' + r + '_' + m, () => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m, flatShading: true }));
const edges = (geo, c) => new THREE.LineSegments(new THREE.EdgesGeometry(geo), mat('ln' + c, () => new THREE.LineBasicMaterial({ color: c, transparent: true, opacity: 0.8 })));
export function buildEnemy(e) {
  const g = new THREE.Group(); const p = {}; g.userData.parts = p; const body = new THREE.Group(); g.add(body); p.body = body;
  const T = e.type;
  if (T === 'worm') {
    p.segs = [];
    for (let k = 0; k < 7; k++) {
      const r = 0.12 - k * 0.012; const seg = new THREE.Group(); seg.position.set(-k * 0.13, 0.15, 0); body.add(seg); p.segs.push(seg);
      const sm = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 0), shell(k ? 0x34102a : 0x46143a)); sm.scale.set(1.2, 0.85, 1); seg.add(sm);
      if (k > 0) { const band = new THREE.Mesh(new THREE.TorusGeometry(r * 0.92, 0.01, 4, 12), mats.glow(0xff4fa0)); band.rotation.y = Math.PI / 2; band.position.x = r * 0.4; seg.add(band); }
      const sp = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.08 + (k === 0 ? 0.04 : 0), 4), shell(0x8a2a60)); sp.position.y = r * 0.8; sp.rotation.z = -0.4; seg.add(sp);
    }
    const h = p.segs[0];
    for (const s of [-1, 1]) { const m = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.13, 4), shell(0xe8b0d0, 0.25, 0.8)); m.rotation.z = -Math.PI / 2 - 0.25; m.rotation.x = s * 0.5; m.position.set(0.13, -0.02, s * 0.05); h.add(m); }
    const eye = box(0.03, 0.025, 0.11, mats.glow(0xff7ac0)); eye.position.set(0.1, 0.035, 0); h.add(eye);
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.12, 4), mats.glow(0xff4fa0)); tail.rotation.z = Math.PI / 2; tail.position.x = -0.08; p.segs[6].add(tail);
  } else if (T === 'flood') {
    const cg = new THREE.IcosahedronGeometry(0.17, 0); const core = new THREE.Mesh(cg, shell(0x2a1208)); core.position.y = 0.3; body.add(core); core.add(edges(cg, 0xff8a3a)); p.fcore = core;
    core.add(sph(0.09, mats.glow(0xff6a1a), 8));
    p.balls = [];
    for (let k = 0; k < 12; k++) { const a = k * 2.399, rr = 0.2 + (k % 3) * 0.06; const s = new THREE.Mesh(new THREE.OctahedronGeometry(0.05 + (k % 4) * 0.012, 0), k % 3 ? shell(0x5a2410) : mats.glow(0xff7a2e)); s.position.set(Math.cos(a) * rr, 0.22 + (k % 4) * 0.07, Math.sin(a) * rr); s.userData.base = s.position.clone(); body.add(s); p.balls.push(s); }
  } else if (T === 'trojan') {
    const pkt = new THREE.Group(); body.add(pkt); p.pkt = pkt;
    p.petals = [];
    for (let k = 0; k < 4; k++) { const pv = new THREE.Group(); const pl = box(0.26, 0.03, 0.26, mats.ebody(0x9fd8ff, 0.3, 0.4)); pl.position.set(0.13, 0, 0); pv.add(pl); pv.rotation.y = k * Math.PI / 2; pv.position.y = 0.06; pkt.add(pv); p.petals.push(pv); }
    const cube = box(0.26, 0.26, 0.26, mats.ebody(0x9fd8ff, 0.3, 0.4)); cube.position.y = 0.2; pkt.add(cube); p.cube = cube;
    const tag = box(0.27, 0.04, 0.27, mats.glow(0x6fd0ff)); tag.position.y = 0.2; pkt.add(tag); p.tag = tag;
    const core = new THREE.Group(); core.position.y = 0.2; body.add(core); p.core = core; core.visible = false;
    { const tg = new THREE.IcosahedronGeometry(0.11, 0); const tc = new THREE.Mesh(tg, shell(0x3a3008, 0.25, 0.8)); tc.add(edges(tg, 0xffe14d)); core.add(tc); core.add(sph(0.045, mats.glow(0xffe14d), 8)); }
    for (let k = 0; k < 6; k++) { const s = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.2, 4), shell(0x6a5010, 0.3, 0.8)); const dir = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]][k]; s.position.set(dir[0] * 0.14, dir[1] * 0.14, dir[2] * 0.14); s.lookAt(dir[0], dir[1], dir[2]); s.rotateX(Math.PI / 2); core.add(s); }
  } else if (T === 'ransom') {
    const robeG = new THREE.ConeGeometry(0.21, 0.48, 6); const robe = new THREE.Mesh(robeG, shell(0x3a0a12)); robe.position.y = 0.25; body.add(robe); robe.add(edges(robeG, 0xff3b3b));
    const hem = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.012, 4, 6), mats.glow(0xff3b3b)); hem.rotation.x = Math.PI / 2; hem.position.y = 0.03; body.add(hem);
    const head = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), shell(0x24060a)); head.scale.set(1, 1.3, 1); head.position.y = 0.55; body.add(head);
    const visor = box(0.03, 0.03, 0.13, mats.glow(0xff3b3b)); visor.position.set(0.09, 0.56, 0); body.add(visor);
    for (const s of [-1, 1]) { const sp = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.16, 4), shell(0x5a1018)); sp.position.set(0, 0.45, s * 0.14); sp.rotation.x = s * 0.9; body.add(sp); }
    const lock = new THREE.Group(); lock.position.set(0, 0.86, 0); body.add(lock); p.lock = lock;
    lock.add(box(0.15, 0.12, 0.06, mat('gold', () => new THREE.MeshStandardMaterial({ color: 0xc89020, metalness: 0.9, roughness: 0.25, emissive: 0x804000, emissiveIntensity: 0.6 }))));
    lock.add(box(0.03, 0.05, 0.065, mats.glow(0xff3b3b)));
    const sh = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.016, 6, 12, Math.PI), shell(0xe0c080, 0.2, 0.95)); sh.position.y = 0.06; lock.add(sh);
    const ring = new THREE.Group(); ring.position.y = 0.3; body.add(ring); p.ring = ring;
    for (let k = 0; k < 12; k++) { const l = new THREE.Mesh(new THREE.TorusGeometry(0.028, 0.008, 4, 8), shell(0x9a8a70, 0.3, 0.9)); const a = k / 12 * Math.PI * 2; l.position.set(Math.cos(a) * 0.3, 0, Math.sin(a) * 0.3); l.rotation.y = -a; l.rotation.x = k % 2 ? Math.PI / 2 : 0; ring.add(l); }
  } else if (T === 'hotspot') {
    const dg = new THREE.CylinderGeometry(0.15, 0.1, 0.06, 8); const disc = new THREE.Mesh(dg, shell(0x2a1044)); body.add(disc); disc.add(edges(dg, 0xd36bff));
    const core = sph(0.06, mats.glow(0xd36bff), 10); core.position.y = 0.05; body.add(core); p.core = core;
    const wing = new THREE.Group(); body.add(wing); p.wing = wing;
    for (let k = 0; k < 3; k++) { const a = k / 3 * Math.PI * 2 + 0.5; const arm = box(0.2, 0.02, 0.03, shell(0x4a2a6a)); arm.position.set(Math.cos(a) * 0.17, 0, Math.sin(a) * 0.17); arm.rotation.y = -a; wing.add(arm); const rot = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.008, 12), mat('rotor', () => new THREE.MeshBasicMaterial({ color: 0xe8b0ff, transparent: true, opacity: 0.3, depthWrite: false }))); rot.position.set(Math.cos(a) * 0.27, 0.02, Math.sin(a) * 0.27); wing.add(rot); }
    p.arcs = [];
    for (let k = 0; k < 3; k++) { const a = new THREE.Mesh(new THREE.TorusGeometry(0.08 + k * 0.06, 0.01, 4, 16, Math.PI * 0.7), mats.glow(0xe8b0ff)); a.rotation.z = Math.PI * 0.15; a.rotation.y = Math.PI / 2; a.position.y = 0.12; body.add(a); p.arcs.push(a); }
    const shd = new THREE.Mesh(new THREE.CircleGeometry(0.2, 16), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false })); shd.rotation.x = -Math.PI / 2; g.add(shd); p.shadow = shd;
  } else if (T === 'packer') {
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.13, 0), mats.glow(0x36e0c0)); core.position.y = 0.32; body.add(core); p.core = core;
    p.plates = [];
    for (let k = 0; k < 4; k++) { const pg = new THREE.BoxGeometry(0.035, 0.3, 0.22); const pl = new THREE.Mesh(pg, shell(0x123a36, 0.3, 0.8)); pl.add(edges(pg, 0x36e0c0)); const pv = new THREE.Group(); pl.position.x = 0.2; pv.add(pl); pv.rotation.y = k * Math.PI / 2; pv.position.y = 0.32; body.add(pv); p.plates.push(pv); }
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.17, 0.12, 6), shell(0x0e2624)); base.position.y = 0.06; body.add(base);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.12, 4), shell(0x123a36)); cap.position.y = 0.56; body.add(cap);
  } else if (T === 'wankui') {
    const cg = new THREE.IcosahedronGeometry(0.42, 1); const core = new THREE.Mesh(cg, shell(0x2a0a06, 0.3, 0.7)); core.position.y = 0.75; body.add(core); core.add(edges(cg, 0xff5030)); p.core = core;
    const eye = sph(0.2, mats.glow(0xff5030)); eye.position.set(0.32, 0.8, 0); body.add(eye); p.eye = eye;
    p.bots = [];
    for (let k = 0; k < 28; k++) { const b = box(0.12, 0.12, 0.12, k % 4 ? shell(0x3a1408, 0.3, 0.7) : mats.glow(0xff7a40)); b.userData.o = [k * 0.618 * Math.PI * 2, 0.6 + (k % 5) * 0.1, (k % 7) / 7 * 1.2 - 0.3, 0.5 + (k % 3) * 0.4]; body.add(b); p.bots.push(b); }
    const crown = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.04, 8, 32), mats.glow(0xff5030)); crown.rotation.x = Math.PI / 2; crown.position.y = 1.25; body.add(crown); p.crown = crown;
    for (let k = 0; k < 4; k++) { const l = cyl(0.06, 0.1, 0.5, mats.dark(), 6); l.position.set(Math.cos(k * 1.57 + 0.78) * 0.32, 0.2, Math.sin(k * 1.57 + 0.78) * 0.32); body.add(l); }
  } else if (T === 'shenlou') {
    const crysM = new THREE.MeshPhysicalMaterial({ color: 0xb894ff, emissive: 0x5020c0, emissiveIntensity: 0.45, metalness: 0.2, roughness: 0.08, clearcoat: 1, transparent: true, opacity: 0.88, flatShading: true });
    const crys = new THREE.Mesh(new THREE.OctahedronGeometry(0.45, 0), crysM); crys.scale.set(0.75, 1.6, 0.75); crys.position.y = 1.05; body.add(crys); p.crys = crys; crys.add(edges(crys.geometry, 0xe0d0ff));
    const inner = new THREE.Mesh(new THREE.OctahedronGeometry(0.17, 0), mats.glow(0xd0a0ff)); crys.add(inner); p.inner = inner;
    p.shards = [];
    for (let k = 0; k < 6; k++) { const s = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.36, 0.2), shell(0xd8d0f0, 0.05, 1)); s.userData.a = k / 6 * Math.PI * 2; s.add(edges(s.geometry, 0xb06bff)); body.add(s); p.shards.push(s); }
    p.ghosts = [];
    for (let k = 0; k < 2; k++) { const gm = new THREE.Mesh(new THREE.OctahedronGeometry(0.45, 0), mat('ghost', () => new THREE.MeshBasicMaterial({ color: 0xb06bff, transparent: true, opacity: 0.2, wireframe: true, depthWrite: false }))); gm.scale.set(0.75, 1.6, 0.75); gm.position.set(0, 1.05, (k ? 1 : -1) * 0.9); gm.userData.keep = true; body.add(gm); p.ghosts.push(gm); }
    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.7, 0.018, 6, 48), mats.glow(0xb06bff)); halo.rotation.x = Math.PI / 2; halo.position.y = 0.35; body.add(halo); p.halo = halo;
    const baseG = new THREE.CylinderGeometry(0.35, 0.5, 0.16, 8); const base = new THREE.Mesh(baseG, shell(0x1e1036)); base.position.y = 0.08; base.add(edges(baseG, 0xb06bff)); body.add(base);
    for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + 0.4; const pr = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.5, 4), shell(0x2a1850)); pr.position.set(Math.cos(a) * 0.42, 0.3, Math.sin(a) * 0.42); pr.rotation.z = -Math.cos(a) * 0.3; pr.rotation.x = Math.sin(a) * 0.3; body.add(pr); }
  } else if (T === 'zheying') {
    const cg = new THREE.IcosahedronGeometry(0.42, 0); const core = new THREE.Mesh(cg, new THREE.MeshStandardMaterial({ color: 0x1a0610, roughness: 0.25, metalness: 0.8, emissive: 0x40000c, emissiveIntensity: 0.6, flatShading: true })); core.scale.set(1.25, 0.9, 0.95); core.position.y = 0.85; body.add(core); core.add(edges(cg, 0xff2a6a)); p.core = core;
    p.spikes = [];
    for (let k = 0; k < 5; k++) { const s = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.42 - Math.abs(k - 2) * 0.08, 4), mats.glow(0xff2a6a)); s.position.set(-0.05 - Math.abs(k - 2) * 0.06, 0.38, (k - 2) * 0.12); s.rotation.z = 0.5; s.rotation.x = (k - 2) * 0.25; core.add(s); p.spikes.push(s); }
    for (let k = 0; k < 4; k++) { const s = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.28, 4), shell(0x3a0a1a)); s.position.set(-0.15 - k * 0.12, 0.3 - k * 0.03, 0); s.rotation.z = 0.9; core.add(s); p.spikes.push(s); }
    const eye = box(0.05, 0.04, 0.42, mats.glow(0xff2a6a)); eye.position.set(0.5, 0.92, 0); body.add(eye); p.eye = eye;
    const jaw = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.3, 4), shell(0x2a0814)); jaw.rotation.z = -Math.PI / 2; jaw.position.set(0.55, 0.72, 0); body.add(jaw);
    p.wings = [];
    for (const s of [-1, 1]) { const wg = new THREE.Group(); wg.position.set(-0.05, 1.0, s * 0.35); wg.userData.s = s; body.add(wg); for (let k = 0; k < 3; k++) { const bladeG = new THREE.BoxGeometry(0.5 - k * 0.1, 0.03, 0.12); const bl = new THREE.Mesh(bladeG, shell(0x2a0a18, 0.2, 0.9)); bl.add(edges(bladeG, 0xff2a6a)); bl.position.set(-0.2 - k * 0.05, k * 0.08, s * (0.15 + k * 0.12)); bl.rotation.y = s * (0.5 + k * 0.25); bl.rotation.x = s * 0.3; wg.add(bl); } p.wings.push(wg); }
    p.plates = new THREE.Group(); body.add(p.plates); p.plates.visible = false;
    for (let k = 0; k < 6; k++) { const plG = new THREE.BoxGeometry(0.05, 0.46, 0.32); const pl = new THREE.Mesh(plG, shell(0x5a5a6a, 0.25, 0.95)); pl.add(edges(plG, 0xffa0b0)); const pv = new THREE.Group(); pl.position.x = 0.62; pv.add(pl); pv.rotation.y = k * Math.PI / 3; pv.position.y = 0.85; p.plates.add(pv); }
    const tail = new THREE.Group(); body.add(tail); p.tail = [];
    for (let k = 0; k < 6; k++) { const s = new THREE.Mesh(new THREE.OctahedronGeometry(0.13 - k * 0.018, 0), shell(0x24081a)); s.scale.set(1.4, 0.8, 0.9); s.position.set(-0.55 - k * 0.17, 0.62 - k * 0.07, 0); tail.add(s); if (k % 2 === 0) { const b = new THREE.Mesh(new THREE.TorusGeometry(0.1 - k * 0.012, 0.008, 4, 10), mats.glow(0xff2a6a)); b.rotation.y = Math.PI / 2; s.add(b); } p.tail.push(s); }
    for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + 0.78; const lg = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.55, 4), shell(0x2a0a18, 0.2, 0.9)); lg.position.set(Math.cos(a) * 0.3, 0.3, Math.sin(a) * 0.3); lg.rotation.z = Math.PI + Math.cos(a) * 0.4; lg.rotation.x = -Math.sin(a) * 0.4; body.add(lg); }
  }
  const scale = { wankui: 1.15, shenlou: 1.1, zheying: 1.15 }[T] || 1;
  g.scale.setScalar(scale);
  // 护盾泡
  const big = T === 'wankui' || T === 'shenlou' || T === 'zheying';
  const bub = sph(big ? 1.0 : 0.36, mats.soft(0x8ffff0, 0.22), 16); bub.position.y = big ? 0.8 : 0.25; bub.visible = false; bub.userData.keep = true; g.add(bub); p.bubble = bub;
  return shadow(g);
}
// ---------- 图鉴缩略图：用真实模型离屏渲染 ----------
const THUMBS = {}; let TR = null;
export function thumb(kind, type, opts = {}) {
  const key = kind + type + (opts.level || 1) + (opts.branch || '');
  if (THUMBS[key]) return THUMBS[key];
  try {
    if (!TR) {
      const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); r.setPixelRatio(1); r.setSize(200, 200); r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.1;
      const scene = new THREE.Scene(); const pm = new THREE.PMREMGenerator(r); scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.5;
      scene.add(new THREE.HemisphereLight(0xcfe8ff, 0x203040, 1.1)); const d = new THREE.DirectionalLight(0xffffff, 2.2); d.position.set(3, 5, 4); scene.add(d); const rim = new THREE.DirectionalLight(0x6fd8ff, 1.2); rim.position.set(-4, 2, -3); scene.add(rim);
      TR = { r, scene, cam: new THREE.PerspectiveCamera(28, 1, 0.05, 50) };
    }
    const obj = kind === 'tower' ? buildTower({ type, level: opts.level || 1, branch: opts.branch || null, facing: 0 }) : buildEnemy({ type });
    if (obj.userData.parts && obj.userData.parts.shadow) obj.userData.parts.shadow.visible = false;
    if (type === 'trojan') { const p = obj.userData.parts; p.core.visible = true; p.cube.visible = false; p.tag.visible = false; p.petals.forEach(pv => pv.rotation.z = -0.9); }
    obj.updateMatrixWorld(true); const box3 = new THREE.Box3(); obj.traverseVisible(o => { if (o.isMesh) box3.expandByObject(o, true); }); const size = box3.getSize(new THREE.Vector3()), c = box3.getCenter(new THREE.Vector3()); const rr = Math.max(size.x, size.y, size.z);
    TR.cam.position.set(c.x + rr * 1.05, c.y + rr * 0.72, c.z + rr * 1.35); TR.cam.lookAt(c);
    TR.scene.add(obj); TR.r.render(TR.scene, TR.cam); const url = TR.r.domElement.toDataURL(); TR.scene.remove(obj);
    THUMBS[key] = url; return url;
  } catch (e) { return null; }
}