// 程序化建模：塔、敌人、Boss 与场景设施。所有模型由代码生成，并带有各自的连续动作。
import * as THREE from 'three';

// ---------------------------------------------------------------- 几何体缓存
const GEO = new Map();
const G = (key, make) => { let g = GEO.get(key); if (!g) { g = make(); GEO.set(key, g); } return g; };
export const box = (w, h, d) => G(`b${w},${h},${d}`, () => new THREE.BoxGeometry(w, h, d));
export const cyl = (rt, rb, h, seg = 16, open = false) => G(`c${rt},${rb},${h},${seg},${open}`, () => new THREE.CylinderGeometry(rt, rb, h, seg, 1, open));
export const halfCyl = (r, h, seg = 14) => G(`hc${r},${h},${seg}`, () => new THREE.CylinderGeometry(r, r, h, seg, 1, false, 0, Math.PI));
export const sph = (r, ws = 16, hs = 12) => G(`s${r},${ws},${hs}`, () => new THREE.SphereGeometry(r, ws, hs));
export const cone = (r, h, seg = 12) => G(`k${r},${h},${seg}`, () => new THREE.ConeGeometry(r, h, seg));
export const tor = (r, t, rs = 8, ts = 28, arc = Math.PI * 2) => G(`t${r},${t},${rs},${ts},${arc}`, () => new THREE.TorusGeometry(r, t, rs, ts, arc));
export const oct = (r) => G(`o${r}`, () => new THREE.OctahedronGeometry(r, 0));
export const ico = (r, d = 0) => G(`i${r},${d}`, () => new THREE.IcosahedronGeometry(r, d));
export const hexp = (r, h) => G(`h${r},${h}`, () => new THREE.CylinderGeometry(r, r, h, 6));
export const lathe = (pts, seg = 20) => G(`l${pts.map((p) => p.join(',')).join(';')},${seg}`, () => new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(p[0], p[1])), seg));

const WHITE = new THREE.Color(0xffffff);
export const C = {
  firewall: 0x4aa8ff, honeypot: 0xffb347, gatekeeper: 0x9fe8ff, interceptor: 0x3fe0ff, sandbox: 0xb08cff, repair: 0x5dff9a,
};

// ---------------------------------------------------------------- 骨架
export class Rig {
  constructor() {
    this.group = new THREE.Group();
    this.mats = [];
    this.parts = {};
    this.flash = 0;
    this._g = new THREE.Group();
    this.group.add(this._g);
  }

  mat(color, o = {}) {
    const m = new THREE.MeshStandardMaterial({
      color, metalness: o.m ?? 0.35, roughness: o.r ?? 0.5,
      emissive: o.e ?? 0x000000, emissiveIntensity: o.ei ?? 1,
      transparent: (o.o ?? 1) < 1 || !!o.add, opacity: o.o ?? 1,
      flatShading: !!o.f, side: o.side ?? THREE.FrontSide, depthWrite: o.dw ?? true,
      blending: o.add ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.mats.push({ m, e: new THREE.Color(o.e ?? 0x000000), ei: o.ei ?? 1 });
    return m;
  }

  add(geo, mat, x = 0, y = 0, z = 0, parent) {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = !mat.transparent;
    mesh.receiveShadow = false;
    (parent || this._g).add(mesh);
    return mesh;
  }

  grp(x = 0, y = 0, z = 0, parent) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    (parent || this._g).add(g);
    return g;
  }

  setFlash(k) {
    if (k === this.flash) return;
    this.flash = k;
    for (const r of this.mats) {
      r.m.emissive.copy(r.e).lerp(WHITE, k * 0.85);
      r.m.emissiveIntensity = r.ei + k * 0.8;
    }
  }

  // 己方塔的通用底座
  base(accent, r = 0.4) {
    const dark = this.mat(0x1c2533, { m: 0.7, r: 0.35 });
    const ring = this.mat(accent, { e: accent, ei: 1.5, m: 0, r: 0.6 });
    this.add(hexp(r, 0.05), dark, 0, 0.025, 0);
    const t = this.add(tor(r - 0.05, 0.012, 6, 6), ring, 0, 0.055, 0);
    t.rotation.x = Math.PI / 2;
    t.castShadow = false;
    this.parts.baseRing = t;
  }
}

// ---------------------------------------------------------------- 贴图
function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function rnd(seed) { let a = seed; return () => { a = (a * 1664525 + 1013904223) >>> 0; return a / 4294967296; }; }

let TEX = null;
export function textures() {
  if (TEX) return TEX;
  const mk = (draw, size = 256) => {
    const c = canvas(size, size);
    draw(c.getContext('2d'), size);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  };
  // 链路：电路走线
  const link = mk((g, s) => {
    g.fillStyle = '#c9d3de'; g.fillRect(0, 0, s, s);
    const r = rnd(7);
    g.strokeStyle = 'rgba(30,45,65,0.55)'; g.lineWidth = 2;
    for (let i = 0; i < 9; i++) {
      let x = Math.floor(r() * 8) * 32 + 16, y = Math.floor(r() * 8) * 32 + 16;
      g.beginPath(); g.moveTo(x, y);
      for (let k = 0; k < 3; k++) { if (r() < 0.5) x += (r() < 0.5 ? -1 : 1) * 32; else y += (r() < 0.5 ? -1 : 1) * 32; g.lineTo(x, y); }
      g.stroke();
      g.fillStyle = 'rgba(30,45,65,0.7)'; g.beginPath(); g.arc(x, y, 3.5, 0, 7); g.fill();
    }
    g.strokeStyle = 'rgba(255,255,255,0.55)'; g.lineWidth = 3; g.strokeRect(10, 10, s - 20, s - 20);
    g.strokeStyle = 'rgba(30,45,65,0.35)'; g.lineWidth = 1.5;
    for (let i = 1; i < 8; i++) { g.beginPath(); g.moveTo(i * 32, 14); g.lineTo(i * 32, s - 14); g.moveTo(14, i * 32); g.lineTo(s - 14, i * 32); g.stroke(); }
  });
  // 旧链路：铜板、铆钉、斜纹
  const old = mk((g, s) => {
    g.fillStyle = '#d9b48c'; g.fillRect(0, 0, s, s);
    const r = rnd(11);
    for (let i = 0; i < 60; i++) { g.fillStyle = `rgba(${90 + r() * 60},${60 + r() * 40},${30 + r() * 30},${0.12 + r() * 0.18})`; g.fillRect(r() * s, r() * s, 20 + r() * 60, 6 + r() * 20); }
    g.save(); g.beginPath(); g.rect(0, s / 2 - 22, s, 44); g.clip();
    g.fillStyle = 'rgba(60,35,15,0.55)';
    for (let x = -s; x < s * 2; x += 36) { g.beginPath(); g.moveTo(x, s / 2 + 22); g.lineTo(x + 18, s / 2 + 22); g.lineTo(x + 62, s / 2 - 22); g.lineTo(x + 44, s / 2 - 22); g.fill(); }
    g.restore();
    g.strokeStyle = 'rgba(50,28,10,0.8)'; g.lineWidth = 6; g.strokeRect(5, 5, s - 10, s - 10);
    for (const [x, y] of [[20, 20], [s - 20, 20], [20, s - 20], [s - 20, s - 20], [s / 2, 20], [s / 2, s - 20], [20, s / 2], [s - 20, s / 2]]) {
      g.fillStyle = '#6b4526'; g.beginPath(); g.arc(x, y, 8, 0, 7); g.fill();
      g.fillStyle = 'rgba(255,230,200,0.6)'; g.beginPath(); g.arc(x - 2, y - 2, 3, 0, 7); g.fill();
    }
  });
  // 设备平台：六边形蜂窝与插槽
  const platform = mk((g, s) => {
    g.fillStyle = '#b9c6d6'; g.fillRect(0, 0, s, s);
    g.strokeStyle = 'rgba(20,35,55,0.5)'; g.lineWidth = 2;
    const h = 32;
    for (let row = -1; row < s / (h * 1.5) + 1; row++) {
      for (let col = -1; col < s / (h * Math.sqrt(3)) + 1; col++) {
        const cx = col * h * Math.sqrt(3) + (row % 2 ? h * Math.sqrt(3) / 2 : 0), cy = row * h * 1.5;
        g.beginPath();
        for (let k = 0; k < 6; k++) { const a = Math.PI / 6 + k * Math.PI / 3; const x = cx + Math.cos(a) * h, y = cy + Math.sin(a) * h; if (k) g.lineTo(x, y); else g.moveTo(x, y); }
        g.closePath(); g.stroke();
      }
    }
    g.strokeStyle = 'rgba(255,255,255,0.75)'; g.lineWidth = 5; g.beginPath(); g.arc(s / 2, s / 2, 58, 0, 7); g.stroke();
    g.strokeStyle = 'rgba(20,35,55,0.7)'; g.lineWidth = 3; g.beginPath(); g.arc(s / 2, s / 2, 44, 0, 7); g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.6)'; g.lineWidth = 4; g.strokeRect(8, 8, s - 16, s - 16);
  });
  // 机柜面板
  const rack = mk((g, s) => {
    g.fillStyle = '#59636f'; g.fillRect(0, 0, s, s);
    const r = rnd(23);
    for (let y = 10; y < s - 10; y += 22) {
      g.fillStyle = '#1b222b'; g.fillRect(12, y, s - 24, 16);
      for (let x = 20; x < s - 30; x += 9) {
        const v = r();
        g.fillStyle = v > 0.82 ? '#7dffb0' : (v > 0.7 ? '#ffd76a' : (v > 0.6 ? '#ff6b6b' : '#2c3743'));
        g.fillRect(x, y + 5, 5, 5);
      }
      g.fillStyle = '#3a4552'; g.fillRect(s - 70, y + 4, 50, 8);
    }
  });
  const rackEm = mk((g, s) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, s, s);
    const r = rnd(23);
    for (let y = 10; y < s - 10; y += 22) {
      for (let x = 20; x < s - 30; x += 9) {
        const v = r();
        g.fillStyle = v > 0.82 ? '#7dffb0' : (v > 0.7 ? '#ffd76a' : (v > 0.6 ? '#ff6b6b' : '#000'));
        g.fillRect(x, y + 5, 5, 5);
      }
    }
  });
  // 柔光点
  const glow = mk((g, s) => {
    const gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.75)');
    gr.addColorStop(0.6, 'rgba(255,255,255,0.18)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, s, s);
  }, 128);
  // 公网流：流线
  const flow = mk((g, s) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, s, s);
    const r = rnd(31);
    for (let i = 0; i < 70; i++) {
      const y = r() * s, len = 30 + r() * 120;
      g.strokeStyle = `rgba(255,255,255,${0.15 + r() * 0.5})`; g.lineWidth = 1 + r() * 3;
      g.beginPath(); g.moveTo(r() * s, y); g.lineTo(r() * s + len, y); g.stroke();
    }
  });
  TEX = { link, old, platform, rack, rackEm, glow, flow };
  return TEX;
}

// 文字标签精灵
export function textSprite(text, o = {}) {
  const size = o.size ?? 44, pad = o.pad ?? 16;
  const font = `600 ${size}px "Microsoft YaHei","PingFang SC","Noto Sans SC","Segoe UI",sans-serif`;
  const c = canvas(8, 8);
  const g = c.getContext('2d');
  g.font = font;
  let w = g.measureText(text).width, h = size * 1.25;
  if (o.sub) { g.font = `500 ${Math.round(size * 0.62)}px "Microsoft YaHei","PingFang SC",sans-serif`; w = Math.max(w, g.measureText(o.sub).width); h += size * 0.8; }
  c.width = Math.ceil(w + pad * 2); c.height = Math.ceil(h + pad);
  const x = c.getContext('2d');
  x.font = font; x.textBaseline = 'middle';
  const r = Math.min(18, c.height / 2);
  x.beginPath(); x.roundRect(2, 2, c.width - 4, c.height - 4, r);
  x.fillStyle = o.bg ?? 'rgba(6,14,26,0.86)'; x.fill();
  x.lineWidth = 3; x.strokeStyle = o.border ?? '#3fd2ff'; x.stroke();
  x.fillStyle = o.color ?? '#eaf6ff';
  x.fillText(text, pad, pad + size * 0.62);
  if (o.sub) {
    x.font = `500 ${Math.round(size * 0.62)}px "Microsoft YaHei","PingFang SC",sans-serif`;
    x.fillStyle = o.subColor ?? '#9fc4dd';
    x.fillText(o.sub, pad, pad + size * 1.25 + size * 0.42);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: o.depthTest ?? false, depthWrite: false }));
  const H = o.height ?? 0.3;
  sp.scale.set(H * c.width / c.height, H, 1);
  sp.renderOrder = 60;
  sp.userData.aspect = c.width / c.height;
  return sp;
}

// ---------------------------------------------------------------- 塔
export function buildTower(type) {
  const rig = new Rig();
  const P = rig.parts;
  P.l2 = [];
  const t0 = rig.mat(0xe3eaf3, { m: 0.25, r: 0.42 });
  const dark = rig.mat(0x232d3d, { m: 0.65, r: 0.38 });
  rig.base(C[type]);

  if (type === 'firewall') {
    const glow = rig.mat(C.firewall, { e: C.firewall, ei: 1.7, m: 0, r: 0.6 });
    const wallM = rig.mat(C.firewall, { e: C.firewall, ei: 1.1, o: 0.4, side: THREE.DoubleSide, dw: false });
    const core = rig.grp();
    P.core = core;
    for (const sx of [-1, 1]) {
      rig.add(box(0.16, 0.58, 0.3), t0, sx * 0.36, 0.34, 0, core);
      rig.add(box(0.19, 0.07, 0.34), dark, sx * 0.36, 0.66, 0, core);
      rig.add(box(0.045, 0.42, 0.05), glow, sx * 0.27, 0.34, 0, core).castShadow = false;
      rig.add(box(0.2, 0.06, 0.36), dark, sx * 0.36, 0.1, 0, core);
      const wing = rig.add(box(0.05, 0.46, 0.24), dark, sx * 0.47, 0.32, 0, core);
      const wg = rig.add(box(0.02, 0.3, 0.03), glow, sx * 0.5, 0.32, 0, core);
      P.l2.push(wing, wg);
    }
    P.walls = [];
    for (const z of [0, 0.1, -0.1]) {
      const w = rig.add(box(0.55, 0.44, 0.018), wallM, 0, 0.34, z, core);
      w.castShadow = false; P.walls.push(w);
      if (z !== 0) P.l2.push(w);
    }
    P.em = rig.add(oct(0.075), glow, 0, 0.72, 0, core);
    P.em2 = rig.add(tor(0.2, 0.015, 6, 20), glow, 0, 0.72, 0, core);
    P.em2.rotation.x = Math.PI / 2;
    P.l2.push(P.em2);
    P.wallM = wallM;
  } else if (type === 'honeypot') {
    const potM = rig.mat(0xffcf7a, { m: 0.15, r: 0.22, e: 0xff9a2e, ei: 0.35 });
    const honey = rig.mat(0xffb030, { e: 0xffa020, ei: 1.5, m: 0, r: 0.4 });
    const glow = rig.mat(C.honeypot, { e: C.honeypot, ei: 1.8, m: 0, r: 0.5 });
    const pot = lathe([[0.001, 0], [0.2, 0], [0.3, 0.1], [0.33, 0.24], [0.27, 0.38], [0.2, 0.43], [0.25, 0.47]], 22);
    P.pot = rig.add(pot, potM, 0, 0.06, 0);
    P.honey = rig.add(sph(0.2), honey, 0, 0.27, 0);
    rig.add(cyl(0.26, 0.26, 0.045, 18), dark, 0, 0.54, 0);
    rig.add(cyl(0.012, 0.012, 0.24, 6), dark, 0, 0.68, 0);
    P.tip = rig.add(sph(0.038), glow, 0, 0.81, 0);
    P.bait = [];
    for (let i = 0; i < 3; i++) P.bait.push(rig.add(box(0.06, 0.06, 0.06), glow, 0, 0.3, 0));
    P.ring = rig.add(tor(0.5, 0.012, 6, 32), rig.mat(C.honeypot, { e: C.honeypot, ei: 1.5, o: 0.7, dw: false, add: true }), 0, 0.2, 0);
    P.ring.rotation.x = Math.PI / 2;
    // 分支 A：幻影
    const holo = rig.mat(0xffd9a0, { e: 0xffb347, ei: 1.0, o: 0.32, dw: false });
    P.holos = [rig.add(pot, holo, 0, 0.06, 0), rig.add(pot, holo, 0, 0.06, 0)];
    P.l2.push(...P.holos);
    // 分支 B：爆裂
    P.spikes = [];
    const spikeM = rig.mat(0xff5a3c, { e: 0xff3a1a, ei: 1.2, m: 0.4, r: 0.4 });
    for (let i = 0; i < 6; i++) {
      const s = rig.add(cone(0.05, 0.2, 8), spikeM, 0, 0.3, 0);
      P.spikes.push(s); P.l2.push(s);
    }
    P.hot = rig.add(ico(0.1), rig.mat(0xff4a2a, { e: 0xff3010, ei: 2.2 }), 0, 0.27, 0);
    P.l2.push(P.hot);
    P.potM = potM; P.honeyM = honey;
  } else if (type === 'gatekeeper') {
    const glow = rig.mat(C.gatekeeper, { e: C.gatekeeper, ei: 1.6, m: 0, r: 0.5 });
    rig.add(cyl(0.38, 0.42, 0.1, 24), dark, 0, 0.1, 0);
    rig.add(cyl(0.2, 0.25, 0.3, 8), t0, 0, 0.3, 0);
    rig.add(cyl(0.12, 0.12, 0.06, 8), dark, 0, 0.48, 0);
    P.ring = rig.add(tor(0.3, 0.028, 8, 28), glow, 0, 0.3, 0);
    P.ring.rotation.x = Math.PI / 2;
    P.ring2 = rig.add(tor(0.37, 0.022, 8, 28), glow, 0, 0.47, 0);
    P.ring2.rotation.x = Math.PI / 2;
    P.l2.push(P.ring2);
    P.arms = [];
    for (let i = 0; i < 4; i++) {
      const a = rig.grp(0, 0.14, 0);
      a.rotation.y = i * Math.PI / 2 + Math.PI / 4;
      const arm = rig.grp(0, 0, 0.3, a);
      rig.add(box(0.1, 0.36, 0.1), t0, 0, 0.16, 0, arm);
      rig.add(box(0.12, 0.08, 0.16), dark, 0, 0.36, -0.04, arm);
      P.arms.push(arm);
      const pl = rig.add(box(0.04, 0.3, 0.16), dark, 0, 0.26, 0.42, a);
      P.l2.push(pl);
    }
    P.beam = rig.add(cyl(0.03, 0.03, 1.3, 8, true), rig.mat(C.gatekeeper, { e: C.gatekeeper, ei: 1.6, o: 0.55, add: true, dw: false, side: THREE.DoubleSide }), 0, 1.05, 0);
    P.glow = glow;
  } else if (type === 'interceptor') {
    const glow = rig.mat(C.interceptor, { e: C.interceptor, ei: 1.8, m: 0, r: 0.5 });
    rig.add(cyl(0.1, 0.15, 0.22, 12), t0, 0, 0.17, 0);
    const head = rig.grp(0, 0.4, 0);
    P.head = head;
    rig.add(box(0.24, 0.18, 0.32), t0, 0, 0, 0, head);
    rig.add(box(0.26, 0.05, 0.2), dark, 0, 0.11, -0.02, head);
    const barrel = rig.grp(0, 0, 0.16, head);
    P.barrel = barrel;
    const b1 = rig.add(cyl(0.035, 0.045, 0.5, 10), dark, 0, 0, 0.25, barrel);
    b1.rotation.x = Math.PI / 2;
    for (const sx of [-1, 1]) {
      const r = rig.add(box(0.014, 0.02, 0.44), glow, sx * 0.05, 0.02, 0.26, barrel);
      r.castShadow = false;
    }
    for (const sx of [-1, 1]) {
      const f = rig.add(box(0.02, 0.16, 0.2), dark, sx * 0.15, 0, -0.06, head);
      f.rotation.z = sx * 0.35;
    }
    rig.add(box(0.05, 0.05, 0.08), glow, 0, 0.15, 0.08, head);
    // 贯穿：双轨
    P.rails = [];
    for (const sx of [-1, 1]) {
      const r = rig.add(cyl(0.03, 0.04, 0.34, 8), dark, sx * 0.07, -0.02, 0.62, barrel);
      r.rotation.x = Math.PI / 2;
      const g = rig.add(box(0.012, 0.03, 0.32), glow, sx * 0.07, 0.02, 0.62, barrel);
      const cap = rig.add(box(0.16, 0.12, 0.12), dark, 0, 0.0, -0.2, head);
      P.rails.push(r, g, cap);
    }
    P.l2.push(...P.rails);
    // 压制：发射盘 + 冷却罐
    P.dish = rig.add(cyl(0.17, 0.05, 0.1, 18, true), t0, 0, 0, 0.5, barrel);
    P.dish.rotation.x = -Math.PI / 2;
    P.dish.material = rig.mat(0xe3eaf3, { m: 0.25, r: 0.42, side: THREE.DoubleSide });
    P.coil = rig.add(tor(0.1, 0.022, 8, 18), rig.mat(0x7fd0ff, { e: 0x4ab8ff, ei: 1.6 }), 0, 0, 0.4, barrel);
    P.tanks = [];
    for (const sx of [-1, 1]) {
      const tk = rig.add(cyl(0.05, 0.05, 0.2, 10), rig.mat(0x7fd0ff, { e: 0x2a8cff, ei: 0.9, m: 0.3, r: 0.3 }), sx * 0.17, -0.02, -0.04, head);
      P.tanks.push(tk);
    }
    P.l2.push(P.dish, P.coil, ...P.tanks);
    P.glow = glow;
  } else if (type === 'sandbox') {
    const glow = rig.mat(C.sandbox, { e: C.sandbox, ei: 1.7, m: 0, r: 0.5 });
    const glass = rig.mat(0xb9a4ff, { e: 0x6a4cff, ei: 0.5, o: 0.16, dw: false, side: THREE.DoubleSide, m: 0.1, r: 0.1 });
    const cube = rig.grp(0, 0.4, 0);
    P.cube = cube;
    const S = 0.3;
    rig.add(box(S * 2, S * 2, S * 2), glass, 0, 0, 0, cube).castShadow = false;
    for (const a of [-1, 1]) for (const b of [-1, 1]) {
      rig.add(box(0.03, S * 2 + 0.03, 0.03), t0, a * S, 0, b * S, cube);
      rig.add(box(0.03, 0.03, S * 2 + 0.03), t0, a * S, b * S, 0, cube);
      rig.add(box(S * 2 + 0.03, 0.03, 0.03), t0, 0, a * S, b * S, cube);
    }
    P.cubes = [];
    for (let i = 0; i < 7; i++) P.cubes.push(rig.add(box(0.07, 0.07, 0.07), glow, 0, 0, 0, cube));
    P.scan = rig.add(tor(0.36, 0.012, 6, 28), glow, 0, 0.4, 0);
    P.scan.rotation.x = Math.PI / 2;
    rig.add(cyl(0.3, 0.34, 0.07, 6), dark, 0, 0.09, 0);
    P.dish = rig.grp(0, 0.75, 0);
    rig.add(cone(0.13, 0.1, 12), t0, 0, 0, 0, P.dish);
    const ant = rig.add(cyl(0.012, 0.012, 0.16, 6), dark, 0, 0.1, 0, P.dish);
    rig.add(sph(0.03), glow, 0, 0.19, 0, P.dish);
    P.l2.push(P.dish);
  } else if (type === 'repair') {
    const glow = rig.mat(C.repair, { e: C.repair, ei: 1.7, m: 0, r: 0.5 });
    rig.add(cyl(0.3, 0.34, 0.07, 6), dark, 0, 0.09, 0);
    rig.add(cyl(0.18, 0.1, 0.12, 12, true), t0, 0, 0.17, 0);
    const hov = rig.grp(0, 0.5, 0);
    P.hover = hov;
    rig.add(sph(0.12), glow, 0, 0, 0, hov);
    const cross = rig.grp(0, 0, 0, hov);
    P.cross = cross;
    rig.add(box(0.46, 0.07, 0.07), t0, 0, 0, 0, cross);
    rig.add(box(0.07, 0.46, 0.07), t0, 0, 0, 0, cross);
    rig.add(box(0.07, 0.07, 0.46), t0, 0, 0, 0, cross);
    for (const [x, y, z] of [[0.26, 0, 0], [-0.26, 0, 0], [0, 0.26, 0], [0, -0.26, 0]]) rig.add(sph(0.045), glow, x, y, z, cross);
    P.ring = rig.add(tor(0.33, 0.016, 6, 28), glow, 0, 0, 0, hov);
    P.ring2 = rig.add(tor(0.4, 0.014, 6, 28), glow, 0, 0, 0, hov);
    P.sats = [];
    for (let i = 0; i < 3; i++) P.sats.push(rig.add(oct(0.05), glow, 0, 0, 0, hov));
    P.l2.push(P.ring2, ...P.sats);
    P.beam = rig.add(cyl(0.05, 0.16, 0.3, 12, true), rig.mat(C.repair, { e: C.repair, ei: 1.2, o: 0.25, add: true, dw: false, side: THREE.DoubleSide }), 0, 0.3, 0);
  }

  rig.setLevel = (level, branch) => {
    P.level = level; P.branch = branch;
    for (const m of P.l2) m.visible = level >= 2;
    if (type === 'firewall') { P.core.scale.setScalar(level >= 2 ? 1.16 : 1); }
    if (type === 'honeypot') {
      for (const h of P.holos) h.visible = level >= 2 && branch === 'A';
      for (const s of P.spikes) s.visible = level >= 2 && branch === 'B';
      P.hot.visible = level >= 2 && branch === 'B';
      P.honeyM.emissive.setHex(level >= 2 && branch === 'B' ? 0xff3010 : 0xffa020);
      P.honeyM.color.setHex(level >= 2 && branch === 'B' ? 0xff6a3a : 0xffb030);
    }
    if (type === 'interceptor') {
      for (const m of P.rails) m.visible = level >= 2 && branch === 'A';
      P.dish.visible = P.coil.visible = level >= 2 && branch === 'B';
      for (const m of P.tanks) m.visible = level >= 2 && branch === 'B';
      P.barrel.scale.z = level >= 2 ? 1.2 : 1;
    }
    if (type === 'sandbox') P.cube.scale.setScalar(level >= 2 ? 1.18 : 1);
    if (type === 'gatekeeper') P.core = null;
  };
  rig.setLevel(1, null);

  // s: { t, dt, aiming, aimYaw, atk, hit, active, encrypted, sel, pulse }
  rig.update = (dt, t, s) => {
    const lv2 = P.level >= 2;
    const act = s.active ? 1 : 0.35;
    const atk = s.atk ?? 9, hit = s.hit ?? 9;
    if (type === 'firewall') {
      const k = Math.max(0, 1 - atk / 0.25);
      P.wallM.emissiveIntensity = (0.7 + 0.35 * Math.sin(t * 5) + k * 2.2) * act + Math.max(0, 1 - hit / 0.2) * 1.5;
      P.wallM.opacity = 0.3 + 0.1 * Math.sin(t * 3) + k * 0.3;
      P.walls[0].scale.y = 1 + 0.04 * Math.sin(t * 4);
      P.em.rotation.y = t * 2;
      P.em.position.y = 0.72 + 0.03 * Math.sin(t * 3);
      if (P.em2.visible) { P.em2.rotation.z = t * 1.5; }
    } else if (type === 'honeypot') {
      P.pot.rotation.y = t * 0.4;
      P.honey.scale.setScalar(1 + 0.05 * Math.sin(t * 4));
      for (let i = 0; i < P.bait.length; i++) {
        const a = t * 1.6 + i * 2.1;
        P.bait[i].position.set(Math.cos(a) * 0.43, 0.3 + 0.08 * Math.sin(t * 2.4 + i), Math.sin(a) * 0.43);
        P.bait[i].rotation.set(t * 2 + i, t * 1.3, 0);
      }
      const ph = (t * 0.7) % 1;
      P.ring.scale.setScalar(0.5 + ph * 1.5);
      P.ring.material.opacity = (1 - ph) * 0.7 * act;
      P.ring.position.y = 0.12 + ph * 0.2;
      if (lv2 && P.branch === 'A') {
        for (let i = 0; i < 2; i++) {
          const a = t * 1.1 + i * Math.PI;
          P.holos[i].position.set(Math.cos(a) * 0.5, 0.06, Math.sin(a) * 0.5);
          P.holos[i].rotation.y = -a;
        }
      }
      if (lv2 && P.branch === 'B') {
        for (let i = 0; i < 6; i++) {
          const a = i * Math.PI / 3 + t * 0.8;
          P.spikes[i].position.set(Math.cos(a) * 0.36, 0.3, Math.sin(a) * 0.36);
          P.spikes[i].rotation.set(0, -a, -Math.PI / 2);
        }
        P.hot.rotation.set(t * 3, t * 2, 0);
        P.hot.scale.setScalar(1 + 0.2 * Math.sin(t * 9));
      }
      P.tip.scale.setScalar(1 + 0.3 * Math.sin(t * 6));
    } else if (type === 'gatekeeper') {
      P.ring.rotation.z = t * 1.2;
      if (P.ring2.visible) P.ring2.rotation.z = -t * 1.8;
      for (let i = 0; i < 4; i++) {
        const k = Math.max(0, 1 - atk / 0.3);
        P.arms[i].rotation.x = 0.12 + 0.06 * Math.sin(t * 1.7 + i) - k * 0.25;
      }
      P.beam.material.opacity = (0.35 + 0.2 * Math.sin(t * 4)) * act;
      P.beam.scale.x = P.beam.scale.z = 1 + 0.3 * Math.sin(t * 7);
    } else if (type === 'interceptor') {
      // 炮塔在朝向扇区内转向目标
      const want = s.aiming ? s.aimYaw : (s.idleYaw ?? 0);
      let d = want - P.head.rotation.y;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      P.head.rotation.y += d * Math.min(1, dt * 12);
      const k = Math.max(0, 1 - atk / 0.18);
      P.barrel.position.z = 0.16 - k * 0.07;
      P.head.position.y = 0.4 + 0.012 * Math.sin(t * 2.2);
      P.glow.emissiveIntensity = 1.4 + k * 2.5 + 0.3 * Math.sin(t * 5);
      if (lv2 && P.branch === 'B') P.coil.rotation.z = t * 4;
    } else if (type === 'sandbox') {
      P.cube.rotation.y = t * 0.25;
      for (let i = 0; i < P.cubes.length; i++) {
        const a = t * (1.2 + i * 0.17) + i * 1.9, b = t * (0.9 + i * 0.11) + i;
        P.cubes[i].position.set(Math.cos(a) * 0.17, Math.sin(b) * 0.17, Math.sin(a) * 0.17);
        P.cubes[i].rotation.set(t * 2 + i, t * 1.4, 0);
      }
      const k = Math.max(0, 1 - atk / 0.5);
      P.scan.position.y = 0.4 + 0.26 * Math.sin(t * 2.4);
      P.scan.scale.setScalar(1 + k * 0.5);
      if (P.dish.visible) P.dish.rotation.y = t * 1.5;
    } else if (type === 'repair') {
      P.hover.position.y = 0.5 + 0.05 * Math.sin(t * 2);
      P.cross.rotation.y = t * 0.9; P.cross.rotation.x = Math.sin(t * 0.7) * 0.3;
      P.ring.rotation.x = Math.PI / 2 + Math.sin(t * 0.8) * 0.5; P.ring.rotation.z = t * 0.6;
      if (P.ring2.visible) { P.ring2.rotation.y = t * 0.9; P.ring2.rotation.x = Math.cos(t * 0.6) * 0.7; }
      for (let i = 0; i < P.sats.length; i++) {
        const a = t * 1.5 + i * 2.09;
        P.sats[i].position.set(Math.cos(a) * 0.4, Math.sin(t * 2 + i) * 0.12, Math.sin(a) * 0.4);
      }
      P.beam.material.opacity = (0.18 + 0.1 * Math.sin(t * 5)) * act;
    }
    rig.setFlash(Math.max(0, 1 - hit / 0.18) * 0.8);
  };
  return rig;
}

// ---------------------------------------------------------------- 敌人
export function buildEnemy(type) {
  const rig = new Rig();
  const P = rig.parts;
  const t = rig.time || 0;
  if (type === 'worm') {
    const body = rig.mat(0x4a0d16, { m: 0.3, r: 0.5, e: 0xff2040, ei: 0.22 });
    const spike = rig.mat(0xff3355, { e: 0xff2040, ei: 1.3, m: 0.2, r: 0.5 });
    const R = [0.15, 0.135, 0.12, 0.1, 0.08];
    const Z = [0.2, 0.05, -0.09, -0.21, -0.31];
    P.seg = [];
    for (let i = 0; i < 5; i++) {
      const g = rig.grp(0, R[i], Z[i]);
      rig.add(sph(R[i], 12, 10), body, 0, 0, 0, g);
      if (i < 3) { const s = rig.add(cone(0.035, 0.12, 6), spike, 0, R[i] + 0.03, 0, g); s.rotation.x = -0.4; }
      if (i === 0) {
        P.jaw = [];
        for (const sx of [-1, 1]) {
          const j = rig.grp(sx * 0.07, -0.02, 0.1, g);
          const c = rig.add(cone(0.03, 0.15, 6), spike, 0, 0, 0.06, j);
          c.rotation.x = Math.PI / 2;
          P.jaw.push(j);
          rig.add(sph(0.03, 8, 6), rig.mat(0xffe0a0, { e: 0xffd060, ei: 2 }), sx * 0.07, 0.07, 0.1, g);
        }
      }
      P.seg.push(g);
    }
    rig.update = (dt, tm, s) => {
      const ph = s.moved * 9;
      const mv = s.moving ? 1 : 0.25;
      for (let i = 0; i < 5; i++) {
        P.seg[i].position.x = Math.sin(ph - i * 0.9) * 0.05 * mv;
        P.seg[i].position.y = R[i] + Math.abs(Math.sin(ph - i * 0.9)) * 0.025 * mv;
      }
      const k = Math.max(0, 1 - s.atk / 0.35);
      const open = 0.2 + 0.15 * Math.sin(tm * 7) + k * Math.sin(k * Math.PI) * 0.9;
      P.jaw[0].rotation.y = open; P.jaw[1].rotation.y = -open;
      P.seg[0].position.z = Z[0] + k * Math.sin(k * Math.PI) * 0.12;
    };
  } else if (type === 'swarm') {
    const core = rig.mat(0xff6a2a, { e: 0xff4a10, ei: 1.6, m: 0.2, r: 0.4, f: true });
    const bot = rig.mat(0x2a1410, { m: 0.5, r: 0.4, e: 0xff5a20, ei: 0.6, f: true });
    P.core = rig.add(ico(0.13), core, 0, 0.26, 0);
    P.bots = [];
    for (let i = 0; i < 7; i++) P.bots.push(rig.add(oct(0.07), bot, 0, 0.2, 0));
    P.foot = rig.add(tor(0.36, 0.012, 6, 28), rig.mat(0xff6a2a, { e: 0xff5a20, ei: 1.2, o: 0.6, add: true, dw: false }), 0, 0.03, 0);
    P.foot.rotation.x = Math.PI / 2;
    rig.update = (dt, tm, s) => {
      const k = Math.max(0, 1 - s.atk / 0.4);
      const lunge = Math.sin(k * Math.PI) * 0.3;
      P.core.rotation.set(tm * 1.5, tm * 2.1, 0);
      P.core.position.y = 0.26 + 0.03 * Math.sin(tm * 5);
      for (let i = 0; i < 7; i++) {
        const a = tm * 2.4 + i * 0.9;
        const r = 0.22 + 0.05 * Math.sin(tm * 3.3 + i * 1.3) + lunge * 0.3;
        P.bots[i].position.set(Math.cos(a) * r, 0.2 + 0.11 * Math.sin(tm * 2.7 + i * 1.7), Math.sin(a) * r + lunge);
        P.bots[i].rotation.set(tm * 3 + i, tm * 2.2, 0);
      }
      P.foot.scale.setScalar(1 + 0.06 * Math.sin(tm * 6));
    };
  } else if (type === 'trojan') {
    const shellM = rig.mat(0xe9f6ee, { m: 0.2, r: 0.35, e: 0x35ff9a, ei: 0.25 });
    const stripe = rig.mat(0x35ff9a, { e: 0x35ff9a, ei: 1.4, m: 0, r: 0.5 });
    const inner = rig.mat(0xff2a3a, { e: 0xff1030, ei: 1.6, m: 0.2, r: 0.4, f: true });
    const body = rig.grp(0, 0.24, 0);
    P.body = body;
    P.shells = [];
    for (const sx of [-1, 1]) {
      const g = rig.grp(0, 0, 0, body);
      const h = rig.add(halfCyl(0.16, 0.36), shellM, 0, 0, 0, g);
      h.rotation.z = Math.PI / 2; h.rotation.y = sx > 0 ? 0 : Math.PI;
      const st = rig.add(box(0.02, 0.05, 0.3), stripe, sx * 0.165, 0.02, 0, g);
      P.shells.push(g);
      P['st' + (sx > 0 ? 1 : 0)] = st;
    }
    // “正常数据包”的对勾标记
    P.tick = rig.grp(0, 0.17, 0, body);
    const t1 = rig.add(box(0.03, 0.02, 0.09), stripe, 0.03, 0, 0.04, P.tick); t1.rotation.y = 0.8;
    const t2 = rig.add(box(0.03, 0.02, 0.17), stripe, -0.02, 0, -0.02, P.tick); t2.rotation.y = -0.7;
    P.core = rig.add(ico(0.11), inner, 0, 0, 0, body);
    P.spikes = [];
    for (let i = 0; i < 8; i++) {
      const d = new THREE.Vector3(Math.cos(i * 0.785) * Math.cos((i % 3) * 0.9 - 0.9), Math.sin((i % 3) * 0.9 - 0.9), Math.sin(i * 0.785) * Math.cos((i % 3) * 0.9 - 0.9)).normalize();
      const s = rig.add(cone(0.03, 0.12, 5), inner, d.x * 0.13, d.y * 0.13, d.z * 0.13, body);
      s.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d);
      P.spikes.push(s);
    }
    P.ring = rig.add(tor(0.26, 0.01, 6, 24), rig.mat(0x35ff9a, { e: 0x35ff9a, ei: 1.2, o: 0.6, add: true, dw: false }), 0, 0.03, 0);
    P.ring.rotation.x = Math.PI / 2;
    P.open = 0; P.shellM = shellM; P.stripe = stripe;
    rig.update = (dt, tm, s) => {
      const want = s.revealed ? 1 : 0;
      P.open += (want - P.open) * Math.min(1, dt * 6);
      const o = P.open;
      P.shells[0].position.x = -o * 0.13; P.shells[1].position.x = o * 0.13;
      P.shells[0].rotation.z = o * 0.25; P.shells[1].rotation.z = -o * 0.25;
      P.tick.visible = o < 0.5;
      P.tick.scale.setScalar(1 - o * 2);
      P.ring.visible = o < 0.5;
      P.shellM.color.setHex(0xe9f6ee).lerp(new THREE.Color(0x5a1018), o);
      P.shellM.emissive.setHex(0x35ff9a).lerp(new THREE.Color(0xff2030), o);
      P.stripe.emissive.setHex(0x35ff9a).lerp(new THREE.Color(0xff2030), o);
      P.core.scale.setScalar(0.6 + o * 0.5 + 0.08 * Math.sin(tm * 8));
      P.core.rotation.set(tm * 2, tm * 3, 0);
      P.body.position.y = 0.24 + 0.03 * Math.sin(tm * 3.2);
      P.body.rotation.y = tm * 0.5;
    };
  } else if (type === 'ransom') {
    const body = rig.mat(0x2b0f3f, { m: 0.5, r: 0.35, e: 0xc040ff, ei: 0.3 });
    const metal = rig.mat(0x8a7a9a, { m: 0.9, r: 0.25 });
    const glow = rig.mat(0xff4ae0, { e: 0xff30d0, ei: 2, m: 0, r: 0.5 });
    const g = rig.grp(0, 0.3, 0);
    P.body = g;
    rig.add(box(0.3, 0.24, 0.2), body, 0, 0, 0, g);
    rig.add(box(0.32, 0.04, 0.22), metal, 0, 0.12, 0, g);
    rig.add(box(0.32, 0.04, 0.22), metal, 0, -0.12, 0, g);
    const key = rig.add(cyl(0.04, 0.04, 0.02, 10), glow, 0, 0.02, 0.105, g); key.rotation.x = Math.PI / 2;
    rig.add(box(0.025, 0.08, 0.02), glow, 0, -0.04, 0.105, g);
    P.shackle = rig.grp(0, 0.13, 0, g);
    const sh = rig.add(tor(0.1, 0.028, 8, 16, Math.PI), metal, 0, 0, 0, P.shackle);
    rig.add(box(0.056, 0.08, 0.056), metal, 0.1, -0.03, 0, P.shackle);
    rig.add(box(0.056, 0.08, 0.056), metal, -0.1, -0.03, 0, P.shackle);
    P.shards = [];
    for (let i = 0; i < 2; i++) P.shards.push(rig.add(oct(0.06), glow, 0, 0, 0, g));
    rig.update = (dt, tm, s) => {
      const k = Math.max(0, 1 - s.atk / 0.45);
      P.body.position.y = 0.3 + 0.04 * Math.sin(tm * 2.6);
      P.shackle.position.y = 0.13 + k * 0.1;
      P.shackle.rotation.z = k * 0.25;
      for (let i = 0; i < 2; i++) {
        const a = tm * 2.2 + i * Math.PI;
        P.shards[i].position.set(Math.cos(a) * 0.27, 0.02 + 0.06 * Math.sin(tm * 3 + i), Math.sin(a) * 0.27);
        P.shards[i].rotation.set(tm * 3, tm * 2, 0);
      }
      glow.emissiveIntensity = 1.6 + k * 2.5;
    };
  } else if (type === 'hotspot') {
    const body = rig.mat(0x2a1030, { m: 0.6, r: 0.35 });
    const glow = rig.mat(0xff4ab0, { e: 0xff30a0, ei: 1.8, m: 0, r: 0.5 });
    const g = rig.grp(0, 0, 0);
    P.body = g;
    rig.add(cyl(0.13, 0.1, 0.07, 16), body, 0, 0, 0, g);
    rig.add(sph(0.06), glow, 0, -0.05, 0, g);
    P.rot = [];
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2 + Math.PI / 4;
      const arm = rig.add(box(0.2, 0.02, 0.035), body, Math.cos(a) * 0.16, 0, Math.sin(a) * 0.16, g);
      arm.rotation.y = -a;
      rig.add(tor(0.07, 0.012, 6, 16), glow, Math.cos(a) * 0.27, 0.01, Math.sin(a) * 0.27, g).rotation.x = Math.PI / 2;
      const b = rig.add(box(0.12, 0.006, 0.022), glow, Math.cos(a) * 0.27, 0.02, Math.sin(a) * 0.27, g);
      P.rot.push(b);
    }
    P.arcs = [];
    for (let i = 0; i < 3; i++) {
      const arc = rig.add(tor(0.08 + i * 0.06, 0.012, 6, 14, Math.PI * 0.6), glow, 0, 0.1, 0, g);
      arc.rotation.z = Math.PI * 0.2;
      P.arcs.push(arc);
    }
    rig.update = (dt, tm, s) => {
      P.body.position.y = 0.05 * Math.sin(tm * 3);
      P.body.rotation.z = 0.08 * Math.sin(tm * 2.1);
      for (const b of P.rot) b.rotation.y = tm * 30;
      for (let i = 0; i < 3; i++) P.arcs[i].scale.setScalar(1 + 0.12 * Math.sin(tm * 6 - i * 0.9));
    };
  } else if (type === 'packer') {
    const shell = rig.mat(0x1a2630, { m: 0.6, r: 0.35, e: 0xff3a8a, ei: 0.2, f: true });
    const glow = rig.mat(0xff5aa0, { e: 0xff3a8a, ei: 1.6, m: 0, r: 0.5 });
    const leg = rig.mat(0x3a2a3a, { m: 0.7, r: 0.4 });
    rig.add(hexp(0.27, 0.14), shell, 0, 0.2, 0);
    const dome = rig.add(ico(0.25, 1), shell, 0, 0.27, 0);
    dome.scale.y = 0.55;
    rig.add(tor(0.27, 0.014, 6, 6), glow, 0, 0.26, 0).rotation.x = Math.PI / 2;
    rig.add(cyl(0.03, 0.05, 0.14, 8), leg, 0, 0.45, 0);
    P.em = rig.add(sph(0.055), glow, 0, 0.54, 0);
    P.legs = [];
    for (let i = 0; i < 6; i++) {
      const a = i * Math.PI / 3;
      const piv = rig.grp(Math.cos(a) * 0.24, 0.2, Math.sin(a) * 0.24);
      piv.rotation.y = -a;
      const l = rig.grp(0, 0, 0, piv);
      rig.add(box(0.2, 0.03, 0.03), leg, 0.1, -0.02, 0, l).rotation.z = -0.5;
      rig.add(box(0.03, 0.16, 0.03), leg, 0.19, -0.12, 0, l);
      P.legs.push(l);
    }
    P.ring = rig.add(tor(0.4, 0.014, 6, 30), rig.mat(0xff5aa0, { e: 0xff3a8a, ei: 1.4, o: 0.6, add: true, dw: false }), 0, 0.12, 0);
    P.ring.rotation.x = Math.PI / 2;
    rig.update = (dt, tm, s) => {
      const ph = s.moved * 8;
      for (let i = 0; i < 6; i++) P.legs[i].rotation.z = Math.sin(ph + (i % 2 ? Math.PI : 0) + i) * 0.35;
      P.em.scale.setScalar(1 + 0.25 * Math.sin(tm * 5));
      const k = (tm * 0.5) % 1;
      P.ring.scale.setScalar(0.6 + k * 1.4);
      P.ring.material.opacity = (1 - k) * 0.55;
    };
  }
  return rig;
}

// ---------------------------------------------------------------- Boss
export function buildBoss(type) {
  const rig = new Rig();
  const P = rig.parts;
  if (type === 'wankui') {
    const body = rig.mat(0x1c0d12, { m: 0.6, r: 0.3, e: 0xff2030, ei: 0.35, f: true });
    const glow = rig.mat(0xff3a4a, { e: 0xff2030, ei: 2, m: 0, r: 0.5 });
    const bone = rig.mat(0x9a8a8a, { m: 0.8, r: 0.3 });
    const g = rig.grp(0, 0.95, 0);
    P.body = g;
    const core = rig.add(oct(0.42), body, 0, 0, 0, g);
    core.scale.set(1, 1.5, 1);
    P.core = core;
    rig.add(sph(0.12), glow, 0, 0.05, 0.36, g);
    P.crown = rig.add(tor(0.55, 0.035, 8, 32), glow, 0, 0.45, 0, g);
    P.crown.rotation.x = Math.PI / 2;
    P.arms = [];
    for (let i = 0; i < 6; i++) {
      const a = i * Math.PI / 3;
      const piv = rig.grp(Math.cos(a) * 0.3, -0.1, Math.sin(a) * 0.3, g);
      piv.rotation.y = -a;
      const arm = rig.grp(0, 0, 0, piv);
      rig.add(box(0.07, 0.5, 0.07), bone, 0.18, 0.1, 0, arm).rotation.z = -0.9;
      rig.add(box(0.06, 0.5, 0.06), bone, 0.5, -0.12, 0, arm).rotation.z = 0.5;
      rig.add(cone(0.05, 0.2, 6), glow, 0.6, -0.42, 0, arm).rotation.z = Math.PI;
      P.arms.push(arm);
    }
    P.nodes = [];
    for (let i = 0; i < 12; i++) P.nodes.push(rig.add(oct(0.075), glow, 0, 0, 0));
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12 * 6), 3));
    P.strings = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0xff5060, transparent: true, opacity: 0.7 }));
    rig.group.add(P.strings);
    P.glow = glow; P.bodyM = body;
    rig.update = (dt, tm, s) => {
      const st = s.stage || 0;
      const k = Math.max(0, 1 - s.atk / 0.8);
      P.body.position.y = 0.95 + 0.07 * Math.sin(tm * 1.6);
      P.core.rotation.y = tm * 0.5;
      P.crown.rotation.z = tm * 0.8;
      for (let i = 0; i < 6; i++) P.arms[i].rotation.z = 0.15 * Math.sin(tm * 1.3 + i * 1.1) + k * 0.7;
      const pos = P.strings.geometry.attributes.position;
      const n = 6 + st * 3;
      for (let i = 0; i < 12; i++) {
        const on = i < n;
        P.nodes[i].visible = on;
        const a = tm * (0.7 + st * 0.25) + i * (Math.PI * 2 / n);
        const r = 0.85 + 0.12 * Math.sin(tm * 2 + i);
        const x = Math.cos(a) * r, z = Math.sin(a) * r, y = 0.55 + 0.25 * Math.sin(tm * 1.7 + i * 2.1);
        P.nodes[i].position.set(x, y, z);
        P.nodes[i].rotation.set(tm * 2, tm * 3, 0);
        pos.setXYZ(i * 2, x, y, z);
        pos.setXYZ(i * 2 + 1, on ? Math.cos(a) * 0.2 : 0, P.body.position.y + 0.5, on ? Math.sin(a) * 0.2 : 0);
      }
      pos.needsUpdate = true;
      P.glow.emissiveIntensity = 1.8 + st * 0.6 + k * 2;
      P.bodyM.emissiveIntensity = 0.3 + st * 0.25;
    };
  } else if (type === 'mirage') {
    const core = rig.mat(0x16324a, { m: 0.7, r: 0.2, e: 0x40d0ff, ei: 0.9, f: true });
    const glow = rig.mat(0x7fe8ff, { e: 0x40d0ff, ei: 2, m: 0, r: 0.5 });
    const fin = rig.mat(0xbfefff, { m: 0.3, r: 0.2, e: 0x40d0ff, ei: 0.6, o: 0.85, side: THREE.DoubleSide });
    const g = rig.grp(0, 1.0, 0);
    P.body = g;
    const c = rig.add(cone(0.36, 0.85, 4), core, 0, 0, 0, g);
    c.rotation.x = Math.PI;
    const top = rig.add(oct(0.2), glow, 0, 0.55, 0, g);
    P.rings = [];
    for (let i = 0; i < 3; i++) {
      const r = rig.grp(0, 0.1 - i * 0.2, 0, g);
      const t = rig.add(tor(0.55 + i * 0.2, 0.022, 6, 40), glow, 0, 0, 0, r);
      t.rotation.x = Math.PI / 2;
      for (let k = 0; k < 6; k++) {
        const a = k * Math.PI / 3;
        const f = rig.add(box(0.22, 0.012, 0.12), fin, Math.cos(a) * (0.55 + i * 0.2), 0, Math.sin(a) * (0.55 + i * 0.2), r);
        f.rotation.y = -a + 0.5;
      }
      P.rings.push(r);
    }
    P.shell = rig.add(ico(0.8, 1), rig.mat(0x9fe8ff, { e: 0x40d0ff, ei: 0.8, o: 0.22, dw: false, add: true }), 0, 0, 0, g);
    P.shell.material.wireframe = true;
    P.ghosts = [];
    const gm = rig.mat(0x9fe8ff, { e: 0x40d0ff, ei: 0.6, o: 0.2, dw: false });
    for (let i = 0; i < 2; i++) { const gh = rig.add(cone(0.36, 0.85, 4), gm, 0, 0, 0); gh.rotation.x = Math.PI; P.ghosts.push(gh); }
    P.glow = glow; P.coreM = core; P.finM = fin;
    rig.update = (dt, tm, s) => {
      const st = s.stage || 0;
      const k = Math.max(0, 1 - s.atk / 0.9);
      P.body.position.y = 1.0 + 0.08 * Math.sin(tm * 1.4);
      P.body.rotation.y = tm * 0.3;
      P.rings[0].rotation.set(Math.sin(tm * 0.7) * 0.5, tm * 1.1, 0);
      P.rings[1].rotation.set(Math.cos(tm * 0.6) * 0.7, -tm * 0.8, 0.3);
      P.rings[2].rotation.set(Math.sin(tm * 0.5 + 1) * 0.9, tm * 0.6, -0.2);
      const sc = 1 + k * 0.8;
      P.shell.scale.setScalar(sc + 0.05 * Math.sin(tm * 3));
      P.shell.rotation.set(tm * 0.2, tm * 0.35, 0);
      for (let i = 0; i < 2; i++) {
        const a = tm * 0.9 + i * Math.PI;
        P.ghosts[i].position.set(Math.cos(a) * 0.55, P.body.position.y + 0.1 * Math.sin(tm * 2 + i), Math.sin(a) * 0.55);
        P.ghosts[i].rotation.set(Math.PI, a, 0);
        P.ghosts[i].scale.setScalar(0.7 + 0.1 * Math.sin(tm * 2.5 + i));
      }
      const col = st === 0 ? 0x40d0ff : (st === 1 ? 0xb070ff : 0xff7050);
      P.glow.emissive.setHex(col); P.coreM.emissive.setHex(col); P.finM.emissive.setHex(col);
      P.glow.emissiveIntensity = 1.6 + st * 0.5 + k * 2.5;
    };
  } else if (type === 'zheying') {
    const body = rig.mat(0x140a26, { m: 0.5, r: 0.35, e: 0x9a40ff, ei: 0.5, o: 0.45 });
    const armor = rig.mat(0x2a1a3a, { m: 0.9, r: 0.25, e: 0xff3050, ei: 0.6 });
    const glow = rig.mat(0xd070ff, { e: 0xb040ff, ei: 2.2, m: 0, r: 0.5 });
    const N = 10;
    P.seg = [];
    const R = [0.3, 0.27, 0.25, 0.23, 0.21, 0.19, 0.17, 0.15, 0.13, 0.1];
    for (let i = 0; i < N; i++) {
      const g = rig.grp(0, R[i] + 0.05, 0.55 - i * 0.33);
      rig.add(sph(R[i], 14, 10), body, 0, 0, 0, g);
      const fin = rig.add(box(0.02, R[i] * 1.3, R[i] * 1.2), armor, 0, R[i] * 0.9, -0.03, g);
      fin.rotation.x = -0.5;
      const pl = rig.grp(0, 0, 0, g);
      for (const sx of [-1, 1]) {
        const p = rig.add(box(0.06, R[i] * 1.1, R[i] * 1.3), armor, sx * R[i] * 0.95, 0.02, 0, pl);
        p.rotation.z = sx * 0.25;
      }
      if (i === 0) {
        for (const sx of [-1, 1]) {
          const h = rig.add(cone(0.06, 0.5, 6), armor, sx * 0.17, 0.3, -0.05, g);
          h.rotation.set(-0.7, 0, -sx * 0.35);
          rig.add(sph(0.06, 8, 6), glow, sx * 0.14, 0.08, 0.25, g);
        }
        rig.add(cone(0.09, 0.3, 6), armor, 0, -0.1, 0.3, g).rotation.x = Math.PI / 2;
      }
      P.seg.push({ g, fin, pl });
    }
    P.aura = rig.add(tor(0.9, 0.03, 6, 40), rig.mat(0xff3050, { e: 0xff2040, ei: 1.6, o: 0.7, add: true, dw: false }), 0, 0.1, 0);
    P.aura.rotation.x = Math.PI / 2;
    P.glow = glow; P.bodyM = body; P.armorM = armor;
    rig.update = (dt, tm, s) => {
      const st = s.stage || 0;
      const ph = s.moved * 3.2;
      const cloak = st === 0 ? (s.revealed ? 0.75 : 0.38) : 1;
      P.bodyM.opacity += (cloak - P.bodyM.opacity) * Math.min(1, dt * 5);
      P.bodyM.emissiveIntensity = st === 0 ? 0.35 : (st === 1 ? 0.9 : 1.4);
      P.bodyM.emissive.setHex(st === 2 ? 0xff3050 : 0x9a40ff);
      P.glow.emissive.setHex(st === 2 ? 0xff4060 : 0xb040ff);
      P.armorM.emissiveIntensity = st === 0 ? 0.1 : (st === 1 ? 0.7 : 1.3);
      for (let i = 0; i < N; i++) {
        const o = P.seg[i];
        const w = Math.sin(ph - i * 0.7) * (0.06 + i * 0.018);
        o.g.position.x = w;
        o.g.position.y = R[i] + 0.05 + Math.abs(Math.sin(ph - i * 0.7)) * 0.05;
        o.pl.visible = st >= 1;
        o.fin.scale.set(1, st === 2 ? 1.7 : 1, st === 2 ? 1.5 : 1);
      }
      P.aura.visible = st >= 2;
      P.aura.rotation.z = tm * 2;
      P.aura.scale.setScalar(1 + 0.1 * Math.sin(tm * 5));
    };
  }
  return rig;
}

// ---------------------------------------------------------------- 场景设施
// 交换节点设备。返回 { rig, setIsolated(b), update(dt,t) }
export function buildNode(accent = 0x35d0ff) {
  const rig = new Rig();
  const P = rig.parts;
  const body = rig.mat(0x2a3a4e, { m: 0.6, r: 0.4 });
  const top = rig.mat(0xdfe7f2, { m: 0.3, r: 0.4 });
  const led = rig.mat(0x5dff9a, { e: 0x35ff8a, ei: 1.8, m: 0, r: 0.5 });
  rig.add(cyl(0.36, 0.4, 0.14, 8), body, 0, 0.07, 0);
  rig.add(cyl(0.28, 0.32, 0.1, 8), top, 0, 0.19, 0);
  rig.add(cyl(0.1, 0.12, 0.05, 8), body, 0, 0.265, 0);
  P.leds = [];
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2;
    const l = rig.add(box(0.12, 0.03, 0.03), led, Math.cos(a) * 0.3, 0.2, Math.sin(a) * 0.3);
    l.rotation.y = -a + Math.PI / 2;
    P.leds.push(l);
  }
  // 隔离笼
  const cageM = rig.mat(0xffa53a, { e: 0xff8a20, ei: 1.4, o: 0.3, side: THREE.DoubleSide, dw: false, add: true });
  P.cage = rig.grp();
  const cage = rig.add(cyl(0.5, 0.5, 0.75, 6, true), cageM, 0, 0.4, 0, P.cage);
  cage.castShadow = false;
  for (let i = 0; i < 6; i++) {
    const a = i * Math.PI / 3 + Math.PI / 6;
    rig.add(box(0.035, 0.78, 0.035), rig.mat(0xffa53a, { e: 0xff8a20, ei: 1.5 }), Math.cos(a) * 0.5, 0.4, Math.sin(a) * 0.5, P.cage);
  }
  const topRing = rig.add(tor(0.5, 0.02, 6, 6), rig.mat(0xffa53a, { e: 0xff8a20, ei: 1.8 }), 0, 0.78, 0, P.cage);
  topRing.rotation.x = Math.PI / 2;
  P.cageM = cageM;
  // 直通箭头
  P.flow = rig.grp();
  const fm = rig.mat(0x5dff9a, { e: 0x35ff8a, ei: 1.3, o: 0.85, dw: false, add: true });
  P.arrows = [];
  for (let i = 0; i < 4; i++) {
    const g = rig.grp(0, 0.03, 0, P.flow);
    g.rotation.y = i * Math.PI / 2;
    const a1 = rig.add(box(0.16, 0.012, 0.035), fm, 0.36, 0, 0.06, g); a1.rotation.y = 0.7;
    const a2 = rig.add(box(0.16, 0.012, 0.035), fm, 0.36, 0, -0.06, g); a2.rotation.y = -0.7;
    P.arrows.push(g);
  }
  P.led = led;
  rig.setIsolated = (b) => { P.cage.visible = b; P.flow.visible = !b; P.led.emissive.setHex(b ? 0xff8a20 : 0x35ff8a); P.led.emissiveIntensity = b ? 2.4 : 1.8; };
  rig.setIsolated(false);
  rig.update = (dt, t) => {
    if (P.cage.visible) {
      P.cage.rotation.y = t * 0.25;
      P.cageM.opacity = 0.24 + 0.1 * Math.sin(t * 4);
    } else {
      for (let i = 0; i < 4; i++) {
        const ph = (t * 0.8 + i * 0.25) % 1;
        P.arrows[i].scale.setScalar(0.7 + ph * 0.5);
        P.arrows[i].position.y = 0.03;
      }
    }
  };
  return rig;
}

export function buildEntrance(color) {
  const rig = new Rig();
  const P = rig.parts;
  const body = rig.mat(0x2a3442, { m: 0.7, r: 0.35 });
  const glow = rig.mat(color, { e: color, ei: 1.8, m: 0, r: 0.5 });
  for (const sx of [-1, 1]) {
    rig.add(box(0.13, 0.95, 0.16), body, sx * 0.42, 0.475, 0);
    rig.add(box(0.05, 0.8, 0.05), glow, sx * 0.42, 0.48, 0.09).castShadow = false;
    rig.add(box(0.05, 0.8, 0.05), glow, sx * 0.42, 0.48, -0.09).castShadow = false;
  }
  rig.add(box(1.0, 0.13, 0.2), body, 0, 1.0, 0);
  rig.add(box(0.7, 0.04, 0.05), glow, 0, 1.0, 0.11).castShadow = false;
  P.portal = rig.add(tor(0.33, 0.025, 8, 32), glow, 0, 0.5, 0);
  P.disc = rig.add(cyl(0.31, 0.31, 0.01, 28), rig.mat(color, { e: color, ei: 1.2, o: 0.28, add: true, dw: false, side: THREE.DoubleSide }), 0, 0.5, 0);
  P.disc.rotation.x = Math.PI / 2;
  rig.update = (dt, t) => {
    P.portal.rotation.z = t * 0.9;
    P.disc.material.opacity = 0.22 + 0.12 * Math.sin(t * 3);
    P.disc.scale.setScalar(1 + 0.04 * Math.sin(t * 2));
  };
  return rig;
}

export function buildExit(color) {
  const rig = new Rig();
  const P = rig.parts;
  const body = rig.mat(0x2a3442, { m: 0.7, r: 0.35 });
  const t0 = rig.mat(0xe3eaf3, { m: 0.3, r: 0.4 });
  const glow = rig.mat(color, { e: color, ei: 2, m: 0, r: 0.5 });
  rig.add(cyl(0.42, 0.47, 0.16, 8), body, 0, 0.08, 0);
  rig.add(cyl(0.3, 0.36, 0.1, 8), t0, 0, 0.2, 0);
  P.core = rig.add(ico(0.24, 1), glow, 0, 0.62, 0);
  P.r1 = rig.add(tor(0.4, 0.022, 8, 36), t0, 0, 0.62, 0);
  P.r2 = rig.add(tor(0.48, 0.018, 8, 36), glow, 0, 0.62, 0);
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2 + Math.PI / 4;
    rig.add(box(0.07, 0.5, 0.07), body, Math.cos(a) * 0.43, 0.33, Math.sin(a) * 0.43);
    rig.add(box(0.03, 0.4, 0.03), glow, Math.cos(a) * 0.43, 0.33, Math.sin(a) * 0.43).castShadow = false;
  }
  P.glow = glow; P.hit = 9;
  rig.update = (dt, t, s) => {
    P.hit += dt;
    P.core.rotation.set(t * 0.5, t * 0.8, 0);
    P.r1.rotation.set(Math.PI / 2 + Math.sin(t * 0.7) * 0.5, t * 0.6, 0);
    P.r2.rotation.set(Math.cos(t * 0.5) * 0.8, -t * 0.4, 0.3);
    const k = Math.max(0, 1 - P.hit / 0.5);
    P.glow.emissiveIntensity = 1.05 + 0.25 * Math.sin(t * 2.5) + k * 3;
    P.glow.emissive.setHex(color).lerp(new THREE.Color(0xff2030), k);
  };
  return rig;
}

export function buildRack(h = 1.2, accent = 0x35d0ff) {
  const T = textures();
  const rig = new Rig();
  const m = rig.mat(0xffffff, { m: 0.5, r: 0.45 });
  m.map = T.rack; m.emissiveMap = T.rackEm; m.emissive = new THREE.Color(0xffffff); m.emissiveIntensity = 0.9;
  rig.mats.push({ m, e: new THREE.Color(0xffffff), ei: 0.9 });
  const g = box(0.74, h, 0.74);
  rig.add(g, m, 0, h / 2, 0);
  const cap = rig.mat(0x2a3442, { m: 0.7, r: 0.35 });
  rig.add(box(0.8, 0.05, 0.8), cap, 0, h + 0.02, 0);
  rig.add(box(0.04, 0.03, 0.04), rig.mat(accent, { e: accent, ei: 2 }), 0.3, h + 0.06, 0.3);
  return rig;
}

// 工控机柜 / 储罐
export function buildCabinet(h = 1.0, accent = 0x4dffa6) {
  const rig = new Rig();
  const body = rig.mat(0x3a4a48, { m: 0.6, r: 0.45 });
  const glow = rig.mat(accent, { e: accent, ei: 1.6, m: 0, r: 0.5 });
  rig.add(box(0.76, h, 0.6), body, 0, h / 2, 0);
  rig.add(box(0.8, 0.05, 0.64), rig.mat(0x232d2d, { m: 0.7, r: 0.4 }), 0, h + 0.02, 0);
  for (let i = 0; i < 3; i++) rig.add(box(0.5, 0.04, 0.02), glow, 0, 0.25 + i * 0.22, 0.305).castShadow = false;
  rig.add(cyl(0.06, 0.06, 0.3, 10), body, 0.25, h + 0.15, 0);
  rig.add(sph(0.05), glow, 0.25, h + 0.32, 0);
  return rig;
}

export function buildTank(h = 1.1, accent = 0xffc24d) {
  const rig = new Rig();
  const body = rig.mat(0x4a5560, { m: 0.8, r: 0.3 });
  const glow = rig.mat(accent, { e: accent, ei: 1.4, m: 0, r: 0.5 });
  rig.add(cyl(0.34, 0.34, h, 20), body, 0, h / 2, 0);
  rig.add(sph(0.34, 20, 10), body, 0, h, 0).scale.y = 0.45;
  for (const y of [0.25, 0.6, 0.95]) rig.add(tor(0.345, 0.014, 6, 24), glow, 0, y * h, 0).rotation.x = Math.PI / 2;
  rig.add(box(0.9, 0.05, 0.9), rig.mat(0x232d2d, { m: 0.7, r: 0.4 }), 0, 0.02, 0);
  return rig;
}

// 应急隔离器
export function buildIsolator() {
  const rig = new Rig();
  const body = rig.mat(0x3a2a1a, { m: 0.7, r: 0.35 });
  const glow = rig.mat(0xffa53a, { e: 0xff8a20, ei: 2, m: 0, r: 0.5 });
  rig.add(cyl(0.2, 0.26, 0.16, 6), body, 0, 0.42, 0);
  for (let i = 0; i < 3; i++) {
    const a = i * Math.PI * 2 / 3;
    rig.add(box(0.06, 0.3, 0.06), body, Math.cos(a) * 0.24, 0.34, Math.sin(a) * 0.24).rotation.z = Math.cos(a) * 0.5;
  }
  const beacon = rig.add(oct(0.09), glow, 0, 0.6, 0);
  rig.update = (dt, t) => { beacon.rotation.y = t * 4; beacon.scale.setScalar(1 + 0.2 * Math.sin(t * 9)); };
  return rig;
}

// 通用状态特效部件（护盾泡、加密笼）
export function buildShieldBubble(r, color) {
  const m = new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color) }, uTime: { value: 0 }, uHit: { value: 0 } },
    vertexShader: `varying vec3 vN; varying vec3 vV; varying vec3 vP;
      void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); vP = position; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform vec3 uColor; uniform float uTime; uniform float uHit; varying vec3 vN; varying vec3 vV; varying vec3 vP;
      void main(){ float f = pow(clamp(1.0 - abs(dot(normalize(vN), normalize(vV))), 0.0, 1.0), 2.2);
        float hex = 0.5 + 0.5 * sin(vP.y * 26.0 + uTime * 3.0) * sin(atan(vP.z, vP.x) * 9.0 + uTime);
        float a = f * 0.85 + hex * 0.12 + uHit * 0.5;
        gl_FragColor = vec4(uColor * (1.2 + uHit * 2.0), a); }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(sph(r, 20, 14), m);
  mesh.renderOrder = 20;
  return mesh;
}

export function buildEncryptCage(r, h) {
  const g = new THREE.Group();
  const m = new THREE.MeshBasicMaterial({ color: 0xff3050, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
  const e = new THREE.EdgesGeometry(box(r * 2, h, r * 2));
  const l = new THREE.LineSegments(e, new THREE.LineBasicMaterial({ color: 0xff4060, transparent: true, opacity: 0.95 }));
  g.add(l);
  // 锁形图标
  const body = new THREE.Mesh(box(0.16, 0.13, 0.05), m); body.position.y = h * 0.5 + 0.3;
  const sh = new THREE.Mesh(tor(0.055, 0.016, 6, 12, Math.PI), m); sh.position.y = h * 0.5 + 0.37;
  g.add(body, sh);
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const c = new THREE.Mesh(box(0.02, h, 0.02), m); c.position.set(x * r, h * 0.5, z * r); g.add(c);
  }
  g.userData.update = (t) => { g.rotation.y = t * 1.5; body.rotation.y = -t * 1.5; sh.rotation.y = -t * 1.5; };
  return g;
}
