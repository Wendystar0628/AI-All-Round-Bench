// 特效部件：粒子、扩散环、光束、血条。全部为对象池，导出模式下按帧推进、不依赖真实时间。
import * as THREE from 'three';
import { textures } from './models.js';

export class Particles {
  constructor(max = 3600) {
    this.max = max; this.cur = 0;
    this.pos = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);
    this.size = new Float32Array(max);
    this.alpha = new Float32Array(max);
    this.vel = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max);
    this.grav = new Float32Array(max);
    this.drag = new Float32Array(max);
    this.size0 = new Float32Array(max);
    const geo = new THREE.BufferGeometry();
    this.aPos = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.aCol = new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage);
    this.aSize = new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage);
    this.aAlpha = new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.aPos);
    geo.setAttribute('aColor', this.aCol);
    geo.setAttribute('aSize', this.aSize);
    geo.setAttribute('aAlpha', this.aAlpha);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uMap: { value: textures().glow }, uScale: { value: 600 } },
      vertexShader: `attribute vec3 aColor; attribute float aSize; attribute float aAlpha; varying vec3 vC; varying float vA; uniform float uScale;
        void main(){ vC = aColor; vA = aAlpha; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_PointSize = aSize * uScale / -mv.z; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform sampler2D uMap; varying vec3 vC; varying float vA;
        void main(){ vec4 t = texture2D(uMap, gl_PointCoord); gl_FragColor = vec4(vC * 1.8, t.a * vA); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 30;
    this._c = new THREE.Color();
  }

  spawn(x, y, z, vx, vy, vz, color, size = 0.12, life = 0.6, grav = 0, drag = 0) {
    const i = this.cur; this.cur = (i + 1) % this.max;
    const k = i * 3;
    this.pos[k] = x; this.pos[k + 1] = y; this.pos[k + 2] = z;
    this.vel[k] = vx; this.vel[k + 1] = vy; this.vel[k + 2] = vz;
    this._c.set(color);
    this.col[k] = this._c.r; this.col[k + 1] = this._c.g; this.col[k + 2] = this._c.b;
    this.size0[i] = size; this.life[i] = life; this.maxLife[i] = life; this.grav[i] = grav; this.drag[i] = drag;
  }

  burst(x, y, z, color, n = 12, speed = 1.5, size = 0.12, life = 0.6, grav = 1.5, up = 0.6) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, b = Math.random() * Math.PI - Math.PI / 2;
      const s = speed * (0.4 + Math.random() * 0.8);
      this.spawn(x, y, z, Math.cos(a) * Math.cos(b) * s, Math.sin(b) * s + up, Math.sin(a) * Math.cos(b) * s,
        color, size * (0.6 + Math.random() * 0.8), life * (0.6 + Math.random() * 0.7), grav, 1.5);
    }
  }

  update(dt) {
    const { max, pos, vel, life, maxLife, grav, drag, alpha, size, size0 } = this;
    for (let i = 0; i < max; i++) {
      if (life[i] <= 0) { alpha[i] = 0; continue; }
      life[i] -= dt;
      const k = i * 3;
      vel[k + 1] -= grav[i] * dt;
      const f = Math.max(0, 1 - drag[i] * dt);
      vel[k] *= f; vel[k + 1] *= f; vel[k + 2] *= f;
      pos[k] += vel[k] * dt; pos[k + 1] += vel[k + 1] * dt; pos[k + 2] += vel[k + 2] * dt;
      const t = Math.max(0, life[i] / maxLife[i]);
      alpha[i] = Math.min(1, t * 1.6);
      size[i] = size0[i] * (0.5 + 0.5 * t);
    }
    this.aPos.needsUpdate = true; this.aCol.needsUpdate = true; this.aSize.needsUpdate = true; this.aAlpha.needsUpdate = true;
  }
}

const RING_THIN = new THREE.RingGeometry(0.93, 1, 64);
const RING_THICK = new THREE.RingGeometry(0.8, 1, 64);
RING_THIN.rotateX(-Math.PI / 2); RING_THICK.rotateX(-Math.PI / 2);

export class Rings {
  constructor(n = 56) {
    this.group = new THREE.Group();
    this.items = [];
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(RING_THIN, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
      m.visible = false; m.renderOrder = 25;
      this.group.add(m);
      this.items.push({ m, t: 0, dur: 0, r0: 0, r1: 0, a: 1 });
    }
    this.cur = 0;
  }

  spawn(x, y, z, r0, r1, color, dur = 0.5, thick = false, alpha = 1) {
    const it = this.items[this.cur]; this.cur = (this.cur + 1) % this.items.length;
    it.m.geometry = thick ? RING_THICK : RING_THIN;
    it.m.material.color.set(color);
    it.m.position.set(x, y, z);
    it.m.visible = true;
    it.t = 0; it.dur = dur; it.r0 = r0; it.r1 = r1; it.a = alpha;
    it.m.scale.setScalar(r0);
    return it;
  }

  update(dt) {
    for (const it of this.items) {
      if (!it.m.visible) continue;
      it.t += dt;
      const k = it.t / it.dur;
      if (k >= 1) { it.m.visible = false; continue; }
      const e = 1 - (1 - k) * (1 - k);
      it.m.scale.setScalar(it.r0 + (it.r1 - it.r0) * e);
      it.m.material.opacity = (1 - k) * it.a;
    }
  }
}

const BEAM_GEO = new THREE.BoxGeometry(1, 1, 1);
BEAM_GEO.translate(0, 0, 0.5);

export class Beams {
  constructor(n = 72) {
    this.group = new THREE.Group();
    this.items = [];
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(BEAM_GEO, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
      m.visible = false; m.renderOrder = 26;
      this.group.add(m);
      this.items.push({ m, t: 0, dur: 0, w: 0.05, a: 1 });
    }
    this.cur = 0;
    this._v = new THREE.Vector3();
  }

  spawn(x0, y0, z0, x1, y1, z1, color, width = 0.05, dur = 0.2, alpha = 1) {
    const it = this.items[this.cur]; this.cur = (this.cur + 1) % this.items.length;
    this._place(it.m, x0, y0, z0, x1, y1, z1, width);
    it.m.material.color.set(color);
    it.m.visible = true;
    it.t = 0; it.dur = dur; it.w = width; it.a = alpha;
    return it;
  }

  _place(m, x0, y0, z0, x1, y1, z1, w) {
    m.position.set(x0, y0, z0);
    this._v.set(x1, y1, z1);
    m.lookAt(this._v);
    m.scale.set(w, w, Math.max(0.001, this._v.distanceTo(m.position)));
  }

  update(dt) {
    for (const it of this.items) {
      if (!it.m.visible) continue;
      it.t += dt;
      const k = it.t / it.dur;
      if (k >= 1) { it.m.visible = false; continue; }
      it.m.material.opacity = (1 - k) * it.a;
      it.m.scale.x = it.m.scale.y = it.w * (1 - k * 0.6);
    }
  }
}

const BAR_BG = new THREE.MeshBasicMaterial({ color: 0x05080c, transparent: true, opacity: 0.75, depthTest: false, depthWrite: false });
const BAR_MATS = {
  g: new THREE.MeshBasicMaterial({ color: 0x5dff9a, depthTest: false, depthWrite: false }),
  y: new THREE.MeshBasicMaterial({ color: 0xffd24d, depthTest: false, depthWrite: false }),
  r: new THREE.MeshBasicMaterial({ color: 0xff4d5a, depthTest: false, depthWrite: false }),
  s: new THREE.MeshBasicMaterial({ color: 0x6fd8ff, depthTest: false, depthWrite: false }),
  p: new THREE.MeshBasicMaterial({ color: 0xb08cff, depthTest: false, depthWrite: false }),
};
const BAR_GEO = new THREE.PlaneGeometry(1, 1);
const BAR_FILL = new THREE.PlaneGeometry(1, 1);
BAR_FILL.translate(0.5, 0, 0);

export class Bar {
  constructor(w = 0.5, h = 0.06, kind = 'hp') {
    this.w = w; this.h = h; this.kind = kind;
    this.group = new THREE.Group();
    this.bg = new THREE.Mesh(BAR_GEO, BAR_BG);
    this.bg.scale.set(w + 0.03, h + 0.03, 1);
    this.fill = new THREE.Mesh(BAR_FILL, BAR_MATS.g);
    this.fill.position.set(-w / 2, 0, 0.002);
    this.fill.scale.set(w, h, 1);
    this.bg.renderOrder = 40; this.fill.renderOrder = 41;
    this.group.add(this.bg, this.fill);
    this.group.visible = false;
  }

  set(frac, shieldFrac = 0) {
    if (this.kind === 'hp') {
      this.fill.material = frac > 0.6 ? BAR_MATS.g : (frac > 0.3 ? BAR_MATS.y : BAR_MATS.r);
    }
    this.fill.scale.x = Math.max(0.0001, this.w * Math.min(1, frac));
    this.group.visible = frac > 0.001 && frac < 0.999 || this.force;
  }

  setKind(k) { this.kind = k; this.fill.material = BAR_MATS[k]; }
}

// 合并几何体（仅 position / normal / uv）
export function merge(geos) {
  const pos = [], nor = [], uv = [], idx = [];
  for (const g of geos) {
    const p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv, base = pos.length / 3;
    for (let i = 0; i < p.count; i++) {
      pos.push(p.getX(i), p.getY(i), p.getZ(i));
      nor.push(n.getX(i), n.getY(i), n.getZ(i));
      uv.push(u ? u.getX(i) : 0, u ? u.getY(i) : 0);
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) idx.push(base + g.index.getX(i));
    else for (let i = 0; i < p.count; i++) idx.push(base + i);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  out.setIndex(idx);
  return out;
}

export function at(geo, x, y, z) { const g = geo.clone(); g.translate(x, y, z); return g; }
