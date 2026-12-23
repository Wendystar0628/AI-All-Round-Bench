// Battle effects: particles, data debris, shockwaves, projectiles, beams,
// lightning, heal streams, flashes and floating numbers.
import * as THREE from 'three';
import { RNG } from '../sim/rng.js';
import { DIRS } from '../sim/routing.js';
import { TILE } from './themes.js';
import { tileWorld } from './terrain.js';
import { makeGlow } from './materials.js';
import { textTexture, FONT_NUM } from './textsprite.js';

const MAX_P = 4000;
const MAX_D = 700;
const tmp = new THREE.Vector3();
const tmp2 = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

export class FxLayer {
  constructor(scene, grid, hud) {
    this.scene = scene;
    this.grid = grid;
    this.hud = hud || scene;
    this.viewportHeight = 1080;
    this.rng = new RNG(77);
    this.group = new THREE.Group();
    scene.add(this.group);
    this.initParticles();
    this.initDebris();
    this.rings = [];
    this.beams = [];
    this.popups = [];
    this.shots = new Map();
    this.heals = new Map();
    this.lights = [];
    for (let i = 0; i < 4; i++) {
      const l = new THREE.PointLight(0xffffff, 0, 9, 2);
      this.group.add(l);
      this.lights.push({ l, t: 0, dur: 1, i: 0 });
    }
    this.popupCache = new Map();
  }

  // -------------------------------------------------------- particles
  initParticles() {
    const geo = new THREE.BufferGeometry();
    this.p = [];
    this.pPos = new Float32Array(MAX_P * 3);
    this.pCol = new Float32Array(MAX_P * 3);
    this.pData = new Float32Array(MAX_P * 2); // size, alpha
    geo.setAttribute('position', new THREE.BufferAttribute(this.pPos, 3));
    geo.setAttribute('pcolor', new THREE.BufferAttribute(this.pCol, 3));
    geo.setAttribute('pdata', new THREE.BufferAttribute(this.pData, 2));
    geo.setDrawRange(0, 0);
    this.pUniforms = { uScale: { value: 800 } };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.pUniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `attribute vec3 pcolor; attribute vec2 pdata; uniform float uScale; varying vec3 vC; varying float vA;
        void main(){ vC = pcolor; vA = pdata.y; vec4 mv = modelViewMatrix*vec4(position,1.0); gl_PointSize = pdata.x * uScale / -mv.z; gl_Position = projectionMatrix*mv; }`,
      fragmentShader: `varying vec3 vC; varying float vA;
        void main(){ vec2 d = gl_PointCoord - 0.5; float r = length(d)*2.0; if (r > 1.0) discard;
          float a = pow(1.0 - r, 1.4) * vA; gl_FragColor = vec4(vC * (1.0 + (1.0-r)*1.2), a); }`,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 8;
    this.group.add(this.points);
  }

  particle(x, y, z, vx, vy, vz, color, size, life, gravity = 0, drag = 0) {
    if (this.p.length >= MAX_P) this.p.shift();
    const c = new THREE.Color(color);
    this.p.push({ x, y, z, vx, vy, vz, r: c.r, g: c.g, b: c.b, size, life, age: 0, gravity, drag });
  }

  burst(pos, color, count, { speed = 3, size = 0.14, life = 0.55, up = 1.2, gravity = 5, spread = 0.15 } = {}) {
    const r = this.rng;
    for (let i = 0; i < count; i++) {
      const a = r.range(0, Math.PI * 2), e = r.range(-0.2, 1);
      const v = r.range(0.35, 1) * speed;
      this.particle(pos.x + r.range(-spread, spread), pos.y + r.range(-spread, spread), pos.z + r.range(-spread, spread),
        Math.cos(a) * v * (1 - Math.abs(e) * 0.4), e * v * up, Math.sin(a) * v * (1 - Math.abs(e) * 0.4), color, size * r.range(0.6, 1.4), life * r.range(0.7, 1.3), gravity, 1.6);
    }
  }

  damageSmoke(x, y, z, ratio) {
    const r = this.rng;
    this.particle(x + r.range(-0.3, 0.3), y + r.range(-0.2, 0.2), z + r.range(-0.3, 0.3), r.range(-0.15, 0.15), r.range(0.5, 1.0), r.range(-0.15, 0.15), 0x6a5a66, 0.34, 1.1, -0.2, 0.6);
    if (ratio < 0.35 || r.next() < 0.3) {
      for (let i = 0; i < 3; i++) this.particle(x + r.range(-0.2, 0.2), y, z + r.range(-0.2, 0.2), r.range(-1.4, 1.4), r.range(0.6, 2.2), r.range(-1.4, 1.4), 0xffb040, 0.09, 0.45, 7, 0.5);
    }
  }

  // -------------------------------------------------------- debris
  initDebris() {
    this.d = [];
    this.debris = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.5, roughness: 0.35, emissive: 0x222222 }), MAX_D);
    this.debris.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_D * 3), 3);
    this.debris.count = 0;
    this.debris.frustumCulled = false;
    this.group.add(this.debris);
    this.dummy = new THREE.Object3D();
  }

  shatter(pos, colors, count, { speed = 3.2, size = 0.11, life = 0.9, floor = 0.04 } = {}) {
    const r = this.rng;
    for (let i = 0; i < count; i++) {
      if (this.d.length >= MAX_D) this.d.shift();
      const a = r.range(0, Math.PI * 2), v = r.range(0.4, 1) * speed;
      this.d.push({
        x: pos.x + r.range(-0.2, 0.2), y: pos.y + r.range(-0.15, 0.25), z: pos.z + r.range(-0.2, 0.2),
        vx: Math.cos(a) * v * 0.7, vy: r.range(1.2, 4.2), vz: Math.sin(a) * v * 0.7,
        rx: r.range(0, 6), ry: r.range(0, 6), wx: r.range(-12, 12), wy: r.range(-12, 12),
        s: size * r.range(0.5, 1.5), life: life * r.range(0.7, 1.3), age: 0, floor: pos.y > 1.5 ? -3 : floor,
        color: new THREE.Color(colors[i % colors.length]),
      });
    }
  }

  // -------------------------------------------------------- shapes
  ring(pos, radius, color, { dur = 0.55, width = 0.18, start = 0.2, y = null, opacity = 0.9 } = {}) {
    const m = new THREE.Mesh(new THREE.RingGeometry(1 - width / Math.max(radius, 0.5), 1, 56), makeGlow(color, { opacity }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(pos.x, y ?? pos.y, pos.z);
    m.renderOrder = 7;
    this.group.add(m);
    this.rings.push({ m, t: 0, dur, radius, start, opacity });
  }

  beam(a, b, color, { width = 0.08, dur = 0.18, opacity = 0.95, grow = false } = {}) {
    const len = a.distanceTo(b);
    if (len < 0.01) return;
    const m = new THREE.Mesh(new THREE.CylinderGeometry(width, width, 1, 6, 1, true), makeGlow(color, { opacity }));
    m.position.copy(a).add(b).multiplyScalar(0.5);
    m.scale.y = len;
    m.quaternion.setFromUnitVectors(UP, tmp.copy(b).sub(a).normalize());
    m.renderOrder = 8;
    this.group.add(m);
    this.beams.push({ m, t: 0, dur, opacity, grow });
  }

  bolt(a, b, color, { dur = 0.35, segments = 9, jitter = 0.45 } = {}) {
    const pts = [];
    for (let i = 0; i <= segments; i++) {
      const u = i / segments;
      const p = new THREE.Vector3().lerpVectors(a, b, u);
      if (i && i < segments) p.add(tmp.set(this.rng.range(-jitter, jitter), this.rng.range(-jitter, jitter), this.rng.range(-jitter, jitter)));
      pts.push(p);
    }
    for (let i = 0; i < segments; i++) this.beam(pts[i], pts[i + 1], color, { width: 0.035, dur });
  }

  column(pos, color, { radius = 0.8, height = 4, dur = 0.8 } = {}) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.7, radius, height, 24, 1, true), makeGlow(color, { opacity: 0.55 }));
    m.position.set(pos.x, pos.y + height / 2, pos.z);
    this.group.add(m);
    this.beams.push({ m, t: 0, dur, opacity: 0.55, column: true });
  }

  flashLight(pos, color, intensity = 14, dur = 0.3) {
    let slot = this.lights[0];
    for (const s of this.lights) if (s.t >= s.dur) { slot = s; break; }
    slot.l.position.set(pos.x, pos.y + 0.8, pos.z);
    slot.l.color.set(color);
    slot.i = intensity; slot.t = 0; slot.dur = dur;
  }

  popup(pos, text, color = '#ffffff', { size = 0.5, rise = 1.2, dur = 1.1 } = {}) {
    if (this.popups.length > 40) return;
    const key = text + color;
    let tex = this.popupCache.get(key);
    if (!tex) {
      tex = textTexture(text, { size: 64, color, glow: 'rgba(0,0,0,0.95)', pad: 16, weight: 800, font: FONT_NUM });
      this.popupCache.set(key, tex);
    }
    // constant size on screen (like the other labels), so zooming never inflates them
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, sizeAttenuation: false }));
    const h = size * 50 * ((this.viewportHeight || 1080) / 1080);
    const unit = (2 * Math.tan((34 * Math.PI) / 360)) / (this.viewportHeight || 1080);
    s.scale.set((h * unit * tex.userData.w) / tex.userData.h, h * unit, 1);
    s.position.copy(pos);
    s.renderOrder = 40;
    this.hud.add(s);
    this.popups.push({ s, t: 0, dur, rise });
  }

  tilePos(tile, y = 0.1) {
    const p = tileWorld(this.grid, tile % this.grid.W, (tile / this.grid.W) | 0);
    p.y = y;
    return p;
  }

  simPos(x, z, y = 0.3) {
    const p = tileWorld(this.grid, x, z);
    p.y = y;
    return p;
  }

  // -------------------------------------------------------- events
  handle(ev, game, world) {
    const ent = world.entities;
    switch (ev.type) {
      case 'spawn': {
        const e = game.enemyById(ev.id);
        if (!e || game.stats.totalKills === undefined) break;
        const p = this.simPos(e.x, e.z, e.flying ? e.def.height * TILE : 0.5);
        this.burst(p, 0xff3355, 10, { speed: 1.6, size: 0.12, gravity: 0 });
        break;
      }
      case 'towerAttack': {
        const from = ent.muzzle(ev.id);
        const to = ent.enemyPosition(ev.target) || this.simPos(ev.x, ev.z);
        if (!from) break;
        if (ev.kind === 'firewall') {
          this.burst(to, 0x3fffd0, 8, { speed: 2.2, size: 0.13, gravity: 2 });
          this.burst(to, 0xffa030, 6, { speed: 1.8, size: 0.16, up: 1.6, gravity: -1 });
          this.bolt(tmp2.copy(from).clone(), to, 0x4fffd8, { dur: 0.16, segments: 5, jitter: 0.14 });
        } else if (ev.kind === 'honeypot') {
          this.burst(to, 0xffc040, 7, { speed: 1.4, size: 0.12, gravity: 3 });
        } else {
          this.burst(from, ev.kind === 'suppress' ? 0xffe08a : 0x7fe0ff, ev.kind === 'suppress' ? 3 : 9, { speed: 1.6, size: 0.14, gravity: 0, life: 0.22, spread: 0.04 });
          if (ev.kind === 'shot') this.flashLight(from, 0x6fd0ff, 6, 0.14);
        }
        break;
      }
      case 'beam': {
        const from = ent.muzzle(ev.id);
        const tw = game.towerById(ev.id);
        if (!from || !tw) break;
        const [dx, dz] = DIRS[ev.dir];
        const to = from.clone().add(tmp2.set(dx, 0, dz).multiplyScalar(ev.len * TILE));
        to.y = 0.55;
        this.beam(from, to, 0x8fe8ff, { width: 0.15, dur: 0.32 });
        this.beam(from, to, 0xffffff, { width: 0.05, dur: 0.22 });
        this.beam(from, to, 0x3a8cff, { width: 0.34, dur: 0.42, opacity: 0.35 });
        for (let i = 1; i <= 7; i++) {
          const p = new THREE.Vector3().lerpVectors(from, to, i / 7);
          this.burst(p, 0x8fe8ff, 4, { speed: 1.3, size: 0.11, gravity: 0, life: 0.35 });
        }
        this.flashLight(from, 0x6fd0ff, 16, 0.3);
        break;
      }
      case 'pulse': {
        const p = this.simPos(ev.x, ev.z, 0.14);
        this.ring(p, ev.radius * TILE, 0xb27dff, { dur: 0.6, width: 0.45 });
        this.ring(p, ev.radius * TILE * 0.8, 0x5ae8ff, { dur: 0.45, width: 0.14, y: 0.22 });
        for (let i = 0; i < 26; i++) {
          const a = this.rng.range(0, Math.PI * 2), r = this.rng.range(0.4, ev.radius * TILE);
          this.particle(p.x + Math.cos(a) * r, 0.1, p.z + Math.sin(a) * r, 0, this.rng.range(0.8, 2.2), 0, i % 2 ? 0xb27dff : 0x6ff0ff, 0.12, 0.55, 0, 1);
        }
        break;
      }
      case 'impact': {
        const p = this.simPos(ev.x, ev.z, ev.y === 0.8 ? 0.9 : ev.y > 0.5 ? ev.y * TILE + 0.3 : 0.45);
        if (ev.kind === 'lock' || ev.kind === 'bosslock') {
          this.burst(p, 0xff3d8a, ev.kind === 'bosslock' ? 30 : 14, { speed: 2.6, size: 0.15 });
          this.ring(p, ev.kind === 'bosslock' ? 1.8 : 1.0, 0xff3d8a, { dur: 0.4, width: 0.2 });
          this.flashLight(p, 0xff3070, 10, 0.25);
        } else {
          this.burst(p, ev.kind === 'suppress' ? 0xffe08a : 0x9fefff, ev.kind === 'suppress' ? 4 : 9, { speed: 2.4, size: 0.11, life: 0.35 });
        }
        break;
      }
      case 'towerHit': {
        const p = ent.towerPosition(ev.id, 0.7);
        if (!p) break;
        const col = ev.kind === 'ranged' ? 0xff3d8a : ev.kind === 'payload' ? 0xc04dff : 0xff6a2a;
        const e = ev.from != null ? ent.enemyPosition(ev.from) : null;
        if (e && ev.kind === 'melee') {
          const hit = tmp2.copy(p).lerp(e, 0.45).clone();
          hit.y = Math.max(0.35, e.y);
          this.burst(hit, col, 8, { speed: 2.4, size: 0.12, life: 0.3 });
          this.beam(e, hit, 0xff4060, { width: 0.03, dur: 0.16 });
        } else this.burst(p, col, 9, { speed: 2.2, size: 0.13, life: 0.4 });
        if (ev.absorbed > 0) this.burst(p, 0x7fd8ff, 6, { speed: 1.8, size: 0.12, gravity: 0 });
        if (ev.amount >= 25) this.popup(tmp2.copy(p).add(tmp.set(this.rng.range(-0.4, 0.4), 0.8, 0)), `-${Math.round(ev.amount)}`, '#ff7a6a', { size: 0.42, dur: 0.8, rise: 0.9 });
        break;
      }
      case 'towerDestroyed': {
        const p = this.tilePos(ev.tile, 0.7);
        this.shatter(p, [0xdfe8f6, 0x8296b8, 0x2d63e0, 0x25f5c8], 34, { speed: 3.8, size: 0.16 });
        this.burst(p, 0xff7a3a, 40, { speed: 4, size: 0.22, life: 0.7 });
        this.ring(p, 2.4, 0xff6a3a, { dur: 0.6, width: 0.3, y: 0.15 });
        this.flashLight(p, 0xff7030, 24, 0.5);
        this.popup(tmp2.copy(p).setY(2.2), '设备损毁', '#ff6a5a', { size: 0.6, dur: 1.6 });
        break;
      }
      case 'death': {
        const e = ent.enemies.get(ev.id);
        const p = e ? e.model.group.position.clone().setY(e.model.group.position.y + 0.45) : this.simPos(ev.x, ev.z, 0.5);
        const boss = ev.enemy.startsWith('boss');
        const palette = { worm: [0xff2d6f, 0x5c1240], flood: [0xff5a2a, 0x9a1c20, 0xffb03a], trojan: [0xb04dff, 0x391566], ransom: [0xff2240, 0x9a6a1c], hotspot: [0xff4fd8, 0x561450], packer: [0xffa41f, 0x6b4308] }[ev.enemy] || [0xff3a5a, 0x2a0a1a];
        this.shatter(p, palette, boss ? 160 : ev.enemy === 'flood' ? 26 : 14, { speed: boss ? 6 : 3, size: boss ? 0.26 : 0.11, life: boss ? 1.8 : 0.8 });
        this.burst(p, palette[0], boss ? 120 : 14, { speed: boss ? 7 : 2.6, size: boss ? 0.3 : 0.15, life: boss ? 1.2 : 0.45 });
        this.burst(p, 0x8ff6ff, boss ? 80 : 7, { speed: boss ? 5 : 1.4, size: 0.1, gravity: -2, life: boss ? 1.6 : 0.7 });
        if (boss) {
          this.column(p.clone().setY(0), palette[0], { radius: 2, height: 9, dur: 1.6 });
          this.ring(p, 10, 0xffffff, { dur: 1.2, width: 0.7, y: 0.3 });
          this.flashLight(p, palette[0], 60, 1.2);
        } else if (ev.bounty) this.popup(tmp2.copy(p).add(tmp.set(0, 0.5, 0)), `+${ev.bounty}`, '#ffd56a', { size: 0.34, dur: 0.75, rise: 0.8 });
        break;
      }
      case 'leak': {
        const p = this.tilePos(ev.tile, 1.4);
        this.burst(p, 0xff2248, 36, { speed: 4, size: 0.22 });
        this.ring(p, 3.2, 0xff2248, { dur: 0.75, width: 0.35, y: 0.2 });
        this.column(this.tilePos(ev.tile, 0), 0xff2248, { radius: 1.0, height: 4.5, dur: 0.7 });
        this.popup(tmp2.copy(p).setY(3.0), `中枢 -${ev.amount}`, '#ff5a6e', { size: 0.66, dur: 1.4 });
        this.flashLight(p, 0xff2040, 28, 0.55);
        break;
      }
      case 'place': {
        const p = this.tilePos(ev.tile, this.grid.type[ev.tile] === 'platform' ? 0.7 : 0.15);
        this.ring(p, 1.7, 0x3fffd0, { dur: 0.55, width: 0.22 });
        for (let i = 0; i < 36; i++) {
          const a = (i / 36) * Math.PI * 2;
          this.particle(p.x + Math.cos(a) * 0.9, p.y, p.z + Math.sin(a) * 0.9, -Math.cos(a) * 0.5, this.rng.range(1.2, 3.2), -Math.sin(a) * 0.5, 0x6fffe0, 0.12, 0.6, 1, 1);
        }
        break;
      }
      case 'upgrade': {
        const p = this.tilePos(ev.tile, this.grid.type[ev.tile] === 'platform' ? 0.7 : 0.15);
        this.column(p, 0xffc247, { radius: 0.95, height: 2.8, dur: 0.8 });
        this.ring(p, 2.0, 0xffc247, { dur: 0.6, width: 0.2 });
        for (let i = 0; i < 50; i++) {
          const a = i * 0.5;
          this.particle(p.x + Math.cos(a) * 0.85, p.y + i * 0.02, p.z + Math.sin(a) * 0.85, -Math.sin(a) * 1.4, 1.6, Math.cos(a) * 1.4, 0xffd56a, 0.13, 0.7, 0, 1.2);
        }
        this.popup(tmp2.copy(p).setY(p.y + 2.0), '升级完成', '#ffd56a', { size: 0.5 });
        break;
      }
      case 'remove': {
        const p = this.tilePos(ev.tile, 0.8);
        this.burst(p, 0x9fc8ff, 26, { speed: 2, size: 0.15, gravity: 1 });
        this.popup(p, `+${ev.refund}`, '#ffd56a', { size: 0.46 });
        break;
      }
      case 'isolate': {
        const p = this.tilePos(ev.tile, 0.15);
        this.ring(p, 2.8, 0xff4d6a, { dur: 0.7, width: 0.3 });
        this.ring(p, 1.8, 0x7fe8ff, { dur: 0.5, width: 0.14, y: 0.3 });
        this.column(p, 0xff4d6a, { radius: 1.0, height: 3.2, dur: 0.75 });
        this.popup(tmp2.copy(p).setY(2.6), '节点隔离', '#ff8a9a', { size: 0.58, dur: 1.4 });
        break;
      }
      case 'restore': {
        const p = this.tilePos(ev.tile, 0.2);
        this.ring(p, 2.8, 0xffc247, { dur: 0.8, width: 0.3 });
        this.column(p, 0xffc247, { radius: 0.9, height: 2.6, dur: 0.7 });
        this.burst(p, 0xffc247, 34, { speed: 3, size: 0.16 });
        this.popup(tmp2.copy(p).setY(2.4), '旁路直通', '#ffd56a', { size: 0.62, dur: 1.7 });
        break;
      }
      case 'failClosed': {
        const p = this.tilePos(ev.tile, 1.0);
        this.burst(p, 0xff3040, 26, { speed: 2.6, size: 0.16 });
        this.popup(tmp2.copy(p).setY(2.6), '失效闭锁', '#ff6a5a', { size: 0.55, dur: 1.6 });
        break;
      }
      case 'replicate': {
        const p = this.tilePos(ev.tile, 0.5);
        this.ring(p, 1.3, 0xff4d9a, { dur: 0.4, width: 0.18, y: 0.18 });
        this.burst(p, 0xff4d9a, 14, { speed: 2, size: 0.13 });
        this.popup(tmp2.copy(p).setY(1.4), '复制', '#ff8ac0', { size: 0.38, dur: 0.8 });
        break;
      }
      case 'reveal': {
        const p = ent.enemyPosition(ev.id);
        if (!p) break;
        this.burst(p, 0xd9a8ff, 14, { speed: 2, size: 0.13, gravity: 0 });
        this.ring(p, 1.1, 0xd9a8ff, { dur: 0.35, width: 0.14, y: 0.2 });
        this.popup(tmp2.copy(p).add(tmp.set(0, 0.9, 0)), '显形', '#e0c0ff', { size: 0.36, dur: 0.75 });
        break;
      }
      case 'payload': {
        const p = this.simPos(ev.x, ev.z, 0.4);
        this.ring(p, ev.radius * TILE, 0xc04dff, { dur: 0.55, width: 0.5, y: 0.2 });
        this.burst(p, 0xd060ff, 50, { speed: 4.5, size: 0.24, life: 0.6 });
        this.burst(p, 0xff4060, 24, { speed: 3, size: 0.2, life: 0.5 });
        this.popup(tmp2.copy(p).setY(1.8), '载荷释放', '#e08aff', { size: 0.5 });
        this.flashLight(p, 0xc040ff, 26, 0.45);
        break;
      }
      case 'slam': {
        const p = this.tilePos(ev.tile, 0.2);
        this.ring(p, 2.0, 0xff6a2a, { dur: 0.45, width: 0.3 });
        this.burst(p.clone().setY(0.6), 0xff8a3a, 20, { speed: 3, size: 0.17 });
        this.shatter(p, [0x6b5a4a, 0xff6a2a], 6, { speed: 2.4, size: 0.1 });
        break;
      }
      case 'shieldCast': {
        const from = ent.enemyPosition(ev.id);
        if (!from) break;
        for (const id of ev.targets) {
          const to = ent.enemyPosition(id);
          if (to) this.beam(from, to, 0xffb02a, { width: 0.035, dur: 0.35 });
        }
        this.ring(from, ev.radius * TILE, 0xffb02a, { dur: 0.5, width: 0.12, y: 0.18, opacity: 0.6 });
        break;
      }
      case 'shieldBreak': {
        const p = ev.tower ? ent.towerPosition(ev.id, 0.9) : ent.enemyPosition(ev.id);
        if (!p) break;
        const col = ev.tower ? 0x7fd8ff : 0xffb02a;
        this.shatter(p, [col], 8, { speed: 2.4, size: 0.09, life: 0.5 });
        this.burst(p, col, 10, { speed: 2.2, size: 0.12, life: 0.35 });
        break;
      }
      case 'skill': {
        if (ev.skill === 'trap') {
          const p = ent.towerPosition(ev.id, 0.2);
          if (p) this.ring(p, 3, 0xffc83a, { dur: 0.6, width: 0.3 });
          for (const id of ev.targets) {
            const t = ent.enemyPosition(id);
            if (!t) continue;
            if (p) this.beam(tmp2.copy(p).setY(1.2).clone(), t, 0xffc83a, { width: 0.035, dur: 0.45 });
            this.burst(t, 0xffd56a, 12, { speed: 1.4, size: 0.12, gravity: 0 });
          }
        } else {
          const p = ent.towerPosition(ev.id, 0.2);
          if (!p) break;
          this.ring(p, ev.radius * TILE, 0x3fffd0, { dur: 0.8, width: 0.6 });
          this.ring(p, ev.radius * TILE, 0x7fd8ff, { dur: 1.05, width: 0.2, y: 0.5 });
          this.column(p, 0x3fffd0, { radius: 0.9, height: 4, dur: 0.9 });
          for (const id of ev.targets) {
            const t = ent.towerPosition(id, 1.0);
            if (!t) continue;
            if (id !== ev.id) this.beam(tmp2.copy(p).setY(1.8).clone(), t, 0x3fffd0, { width: 0.045, dur: 0.55 });
            this.burst(t, 0x8ffff0, 18, { speed: 1.8, size: 0.14, gravity: -1 });
          }
          this.popup(tmp2.copy(p).setY(2.8), '冗余切换', '#7fffe0', { size: 0.62, dur: 1.5 });
          this.flashLight(p, 0x30ffc0, 22, 0.7);
        }
        break;
      }
      case 'encrypt': {
        const p = ent.towerPosition(ev.id, 1.0);
        if (!p) break;
        this.burst(p, 0xff3d9a, 24, { speed: 2, size: 0.15, gravity: 0 });
        this.popup(tmp2.copy(p).setY(p.y + 1.0), '已加密', '#ff6ab0', { size: 0.46 });
        break;
      }
      case 'decrypt': {
        const p = ent.towerPosition(ev.id, 1.0);
        if (p) this.burst(p, 0x6ff0ff, 14, { speed: 1.6, size: 0.12, gravity: 0 });
        break;
      }
      case 'item': {
        if (ev.item === 'downgrade') {
          for (const t of ev.tiles) {
            const p = this.tilePos(t, 0.15);
            this.ring(p, 1.2, 0xffa726, { dur: 0.7, width: 0.2 });
            this.burst(p, 0xffa726, 8, { speed: 1, size: 0.13, gravity: -2 });
          }
          this.popup(this.tilePos(ev.tile, 2.0), '协议降级', '#ffc46a', { size: 0.62, dur: 1.6 });
        } else if (ev.item === 'backup') {
          const p = ent.towerPosition(ev.id, 0.6) || this.tilePos(ev.tile, 0.8);
          this.column(this.tilePos(ev.tile, 0.1), 0x5affa0, { radius: 0.9, height: 3, dur: 0.8 });
          for (let i = 0; i < 24; i++) this.particle(p.x + this.rng.range(-0.7, 0.7), p.y + this.rng.range(-0.4, 0.4), p.z + this.rng.range(-0.7, 0.7), 0, this.rng.range(0.8, 2), 0, 0x6affb0, 0.16, 0.8, 0, 0.5);
          this.popup(tmp2.copy(p).setY(p.y + 1.6), '备份还原', '#8affc0', { size: 0.52, dur: 1.4 });
        } else if (ev.item === 'isolator') {
          const p = this.tilePos(ev.tile, 0.2);
          this.ring(p, 2.2, 0x45d6ff, { dur: 0.6, width: 0.24 });
        }
        break;
      }
      case 'isolatorHit': this.burst(this.tilePos(ev.tile, 0.6), 0xff8a3a, 12, { speed: 2.2, size: 0.13 }); break;
      case 'bossWarn': break;
      case 'cut': {
        for (const t of ev.tiles) {
          const p = this.tilePos(t, 0.2);
          const col = ev.kind === 'blackhole' ? 0xa050ff : 0xff2040;
          this.ring(p, 2.6, col, { dur: 0.7, width: 0.35 });
          this.burst(p, col, 30, { speed: 3.4, size: 0.18 });
          this.flashLight(p, col, 20, 0.5);
        }
        this.popup(this.tilePos(ev.tiles[0], 2.4), ev.kind === 'blackhole' ? '路由黑洞' : '链路锁死', ev.kind === 'blackhole' ? '#c99aff' : '#ff6a7a', { size: 0.66, dur: 1.8 });
        break;
      }
      case 'mend': for (const t of ev.tiles) this.burst(this.tilePos(t, 0.4), 0x8fe8ff, 18, { speed: 2, size: 0.14 }); break;
      case 'surge': {
        const p = this.simPos(ev.x, ev.z, 0.2);
        this.ring(p, ev.radius * TILE * 1.2, 0xff5a20, { dur: 0.75, width: 0.7 });
        this.ring(p, ev.radius * TILE * 1.6, 0xffd080, { dur: 1.0, width: 0.2, y: 0.35 });
        this.column(p, 0xff6a20, { radius: 1.2, height: 5, dur: 0.6 });
        this.shatter(p, [0xff6a20, 0x3a1008], 22, { speed: 4.5, size: 0.16 });
        const e = ent.enemyPosition(ev.id);
        if (e) this.bolt(e.clone().setY(2.2), p.clone().setY(0.8), 0xff8a2a, { dur: 0.4, segments: 11, jitter: 0.4 });
        this.flashLight(p, 0xff6020, 34, 0.6);
        break;
      }
      case 'storm': {
        const p = this.simPos(ev.x, ev.z, 0.25);
        this.ring(p, ev.radius * TILE, 0x8af0ff, { dur: 0.9, width: 0.7 });
        this.ring(p, ev.radius * TILE * 0.7, 0xff5ad8, { dur: 0.7, width: 0.35, y: 0.5 });
        const src = ent.enemyPosition(ev.id) || p;
        for (const tw of game.towers) {
          const t = ent.towerPosition(tw.id, 1.0);
          if (t && Math.hypot(tw.x - ev.x, tw.z - ev.z) <= ev.radius) this.bolt(src.clone().setY(2.6), t, this.rng.next() < 0.5 ? 0x9ff4ff : 0xff8ae8, { dur: 0.4, segments: 10, jitter: 0.5 });
        }
        this.popup(p.clone().setY(3.6), '路由风暴', '#9ff4ff', { size: 0.7, dur: 1.6 });
        this.flashLight(p, 0x70e0ff, 30, 0.6);
        break;
      }
      case 'summon': {
        const p = this.simPos(ev.x, ev.z, 0.5);
        this.ring(p, 2.6, 0xff4d6a, { dur: 0.6, width: 0.3, y: 0.15 });
        this.burst(p, 0xff6a3a, 40, { speed: 3.6, size: 0.18 });
        break;
      }
      case 'boss': {
        const tile = game.grid.entries[ev.entry];
        const p = this.tilePos(tile, 0);
        const col = ev.boss === 'boss_wankui' ? 0xff5a20 : ev.boss === 'boss_mirage' ? 0x6fe8ff : 0xa040ff;
        this.column(p, col, { radius: 1.6, height: 11, dur: 2.0 });
        for (let i = 0; i < 4; i++) this.ring(p, 3 + i * 1.8, col, { dur: 0.9 + i * 0.35, width: 0.35, y: 0.15 + i * 0.03 });
        this.burst(p.clone().setY(1.5), col, 90, { speed: 6, size: 0.26, life: 1.2 });
        this.flashLight(p, col, 60, 1.4);
        break;
      }
      case 'phase': {
        const e = ent.enemyPosition(ev.id);
        if (!e) break;
        const col = ev.boss === 'boss_wankui' ? 0xff3010 : ev.boss === 'boss_mirage' ? 0xff5ad8 : 0xff2050;
        this.ring(e, 6.5, col, { dur: 0.9, width: 0.6, y: 0.2 });
        this.ring(e, 4, 0xffffff, { dur: 0.6, width: 0.2, y: 0.4 });
        this.column(e.clone().setY(0), col, { radius: 1.7, height: 7, dur: 1.1 });
        this.burst(e, col, 80, { speed: 5.5, size: 0.24, life: 1.0 });
        this.flashLight(e, col, 50, 1.0);
        break;
      }
      case 'intel': this.popup(this.tilePos(ev.tile, 2.0), `情报 +${ev.amount}`, '#8fd0ff', { size: 0.46, dur: 1.2 }); break;
      case 'bonus': break;
      default:
    }
  }

  // -------------------------------------------------------- update
  update(dt, t, game, world, camera) {
    if (camera) {
      this.pUniforms.uScale.value = this.viewportHeight / (2 * Math.tan((camera.fov * Math.PI) / 360));
    }
    if (game && world) {
      this.updateShots(game, dt, world.entities);
      this.updateHeals(game, t, world.entities);
    }
    // particles
    let n = 0;
    const alive = [];
    for (const p of this.p) {
      p.age += dt;
      if (p.age >= p.life) continue;
      const damp = Math.exp(-p.drag * dt);
      p.vx *= damp; p.vz *= damp; p.vy = p.vy * damp - p.gravity * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      alive.push(p);
      const u = p.age / p.life;
      this.pPos[n * 3] = p.x; this.pPos[n * 3 + 1] = p.y; this.pPos[n * 3 + 2] = p.z;
      this.pCol[n * 3] = p.r; this.pCol[n * 3 + 1] = p.g; this.pCol[n * 3 + 2] = p.b;
      this.pData[n * 2] = p.size * (1 - u * 0.45);
      this.pData[n * 2 + 1] = 1 - u * u;
      n++;
    }
    this.p = alive;
    const geo = this.points.geometry;
    geo.setDrawRange(0, n);
    for (const k of ['position', 'pcolor', 'pdata']) geo.attributes[k].needsUpdate = true;
    // debris
    let m = 0;
    const live = [];
    for (const d of this.d) {
      d.age += dt;
      if (d.age >= d.life) continue;
      d.vy -= 11 * dt;
      d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt;
      if (d.y < d.floor) { d.y = d.floor; d.vy *= -0.35; d.vx *= 0.7; d.vz *= 0.7; d.wx *= 0.6; d.wy *= 0.6; }
      d.rx += d.wx * dt; d.ry += d.wy * dt;
      live.push(d);
      this.dummy.position.set(d.x, d.y, d.z);
      this.dummy.rotation.set(d.rx, d.ry, 0);
      this.dummy.scale.setScalar(d.s * Math.min(1, (d.life - d.age) * 4));
      this.dummy.updateMatrix();
      this.debris.setMatrixAt(m, this.dummy.matrix);
      this.debris.setColorAt(m, d.color);
      m++;
    }
    this.d = live;
    this.debris.count = m;
    this.debris.instanceMatrix.needsUpdate = true;
    if (this.debris.instanceColor) this.debris.instanceColor.needsUpdate = true;
    // rings
    this.rings = this.rings.filter((r) => {
      r.t += dt;
      const u = Math.min(1, r.t / r.dur);
      const e = 1 - (1 - u) * (1 - u);
      r.m.scale.setScalar(r.start + (r.radius - r.start) * e);
      r.m.material.opacity = r.opacity * (1 - u * u);
      if (u < 1) return true;
      this.group.remove(r.m); r.m.geometry.dispose(); r.m.material.dispose();
      return false;
    });
    this.beams = this.beams.filter((b) => {
      b.t += dt;
      const u = Math.min(1, b.t / b.dur);
      b.m.material.opacity = b.opacity * (1 - u);
      if (b.column) { b.m.scale.set(1 - u * 0.5, 1 + u * 0.35, 1 - u * 0.5); }
      else { b.m.scale.x = b.m.scale.z = 1 - u * 0.6; }
      if (u < 1) return true;
      this.group.remove(b.m); b.m.geometry.dispose(); b.m.material.dispose();
      return false;
    });
    this.popups = this.popups.filter((p) => {
      p.t += dt;
      const u = Math.min(1, p.t / p.dur);
      p.s.position.y += p.rise * dt * (1 - u);
      p.s.material.opacity = u < 0.7 ? 1 : 1 - (u - 0.7) / 0.3;
      if (u < 1) return true;
      this.hud.remove(p.s); p.s.material.dispose();
      return false;
    });
    for (const s of this.lights) {
      s.t += dt;
      s.l.intensity = s.t < s.dur ? s.i * (1 - s.t / s.dur) : 0;
    }
  }

  updateShots(game, dt, ent) {
    const seen = new Set();
    for (const s of game.shots) {
      seen.add(s.id);
      let v = this.shots.get(s.id);
      if (!v) {
        const lock = s.kind === 'lock' || s.kind === 'bosslock';
        const start = lock ? (ent.enemyPosition(s.source) || this.simPos(s.sx, s.sz, 0.8)) : (ent.muzzle(s.source) || this.simPos(s.sx, s.sz, 1.3));
        if (lock) start.y += 0.25;
        v = { obj: this.makeShot(s.kind), start, trail: 0, prev: start.clone() };
        v.obj.position.copy(start);
        this.group.add(v.obj);
        this.shots.set(s.id, v);
      }
      const u = Math.min(1, s.t / s.dur);
      let end;
      if (s.target != null) end = ent.enemyPosition(s.target) || this.simPos(s.tx, s.tz, s.ty * TILE + 0.3);
      else end = ent.towerPosition(s.toTower, 0.9) || this.simPos(s.tx, s.tz, 0.9);
      v.prev.copy(v.obj.position);
      v.obj.position.lerpVectors(v.start, end, u);
      if (s.kind === 'lock' || s.kind === 'bosslock') {
        v.obj.position.y += Math.sin(u * Math.PI) * 1.1;
        v.obj.rotation.y += dt * 9;
        v.obj.rotation.z = Math.sin(s.t * 14) * 0.4;
      } else {
        v.obj.lookAt(end);
      }
      if (dt > 0) {
        const col = s.kind === 'suppress' ? 0xffd060 : s.kind === 'shot' ? 0x5fd0ff : 0xff2d80;
        const steps = s.kind === 'suppress' ? 2 : 4;
        for (let i = 0; i < steps; i++) {
          tmp.lerpVectors(v.prev, v.obj.position, i / steps);
          this.particle(tmp.x, tmp.y, tmp.z, 0, 0, 0, col, s.kind === 'bosslock' ? 0.34 : s.kind === 'suppress' ? 0.09 : 0.15, 0.2);
        }
      }
    }
    for (const [id, v] of [...this.shots]) if (!seen.has(id)) { this.group.remove(v.obj); this.shots.delete(id); }
  }

  makeShot(kind) {
    if (!this.shotProto) {
      const lock = new THREE.Group();
      const mat = makeGlow(0xff2d80, { opacity: 1, additive: false });
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.24, 0.14), mat);
      const arc = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.035, 6, 14, Math.PI), makeGlow(0xffd0e8, { additive: false }));
      arc.position.y = 0.12;
      const aura = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.018, 4, 20), makeGlow(0xff2d80, { opacity: 0.8 }));
      lock.add(body, arc, aura);
      const shot = new THREE.Group();
      shot.add(new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.34, 3, 8).rotateX(Math.PI / 2), makeGlow(0xbff0ff, {})));
      shot.add(new THREE.Mesh(new THREE.CapsuleGeometry(0.12, 0.4, 3, 8).rotateX(Math.PI / 2), makeGlow(0x2f9cff, { opacity: 0.45 })));
      const sup = new THREE.Group();
      sup.add(new THREE.Mesh(new THREE.CapsuleGeometry(0.035, 0.22, 3, 6).rotateX(Math.PI / 2), makeGlow(0xffe9a0, {})));
      this.shotProto = { lock, shot, sup };
    }
    const p = this.shotProto;
    if (kind === 'lock') return p.lock.clone();
    if (kind === 'bosslock') { const c = p.lock.clone(); c.scale.setScalar(1.9); return c; }
    return (kind === 'suppress' ? p.sup : p.shot).clone();
  }

  updateHeals(game, t, ent) {
    const want = new Set();
    for (const tw of game.towers) {
      for (const target of tw.healing || []) {
        const key = `${tw.id}:${target}`;
        const a = ent.muzzle(tw.id), b = ent.towerPosition(target, 0.95);
        if (!a || !b) continue;
        want.add(key);
        let v = this.heals.get(key);
        if (!v) {
          const line = new THREE.Mesh(new THREE.BufferGeometry(), makeGlow(0x3dffb0, { opacity: 0.55 }));
          const motes = [0, 1, 2, 3].map(() => {
            const g = new THREE.Group();
            const mat = makeGlow(0x9dffd8, { opacity: 0.95, depthTest: false });
            g.add(new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.07, 0.07), mat), new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.22, 0.07), mat));
            this.group.add(g);
            return g;
          });
          this.group.add(line);
          v = { line, motes, key: '' };
          this.heals.set(key, v);
        }
        const mid = new THREE.Vector3().lerpVectors(a, b, 0.5);
        mid.y += 1.0;
        const curve = new THREE.QuadraticBezierCurve3(a.clone(), mid, b.clone());
        const sig = `${a.x.toFixed(2)},${a.y.toFixed(1)},${b.x.toFixed(2)},${b.z.toFixed(2)}`;
        if (sig !== v.key) {
          v.key = sig;
          v.line.geometry.dispose();
          v.line.geometry = new THREE.TubeGeometry(curve, 20, 0.035, 5, false);
        }
        v.line.material.opacity = 0.35 + Math.sin(t * 8) * 0.15;
        v.motes.forEach((m, i) => { const u = (t * 0.85 + i / 4) % 1; curve.getPoint(u, m.position); m.scale.setScalar(0.5 + Math.sin(u * Math.PI) * 0.7); });
      }
    }
    for (const [key, v] of [...this.heals]) {
      if (want.has(key)) continue;
      this.group.remove(v.line, ...v.motes);
      v.line.geometry.dispose();
      this.heals.delete(key);
    }
  }
}
