// 镜头操作：左键拖拽旋转、右键拖拽平移、滚轮缩放，带阻尼；切换观景点时沿抬高的弧线飞过去；
// 镜头当作一个小球在距离场里移动，碰到地面、山体、滑道、建筑会贴着滑开，不会穿进去。
import * as THREE from '../vendor/three/three.module.js';
import { PARK, SEA } from '../shared/layout.js';
import { clamp, lerp, ss, TAU } from './util.js';
const R = Math.PI / 180, V = (x, y, z) => new THREE.Vector3(x, y, z), KEEP = 1.15;
// 距离场（1m 一格，单位 1/24m）与各处允许的最低高度
export class Field {
  constructor(info, data, W, water) { Object.assign(this, info); this.d = data; this.W = W; this.w = water; }
  cell(i, j, k) { return i < 0 || j < 0 || k < 0 || i >= this.nx || j >= this.ny || k >= this.nz ? 255 : this.d[i + this.nx * (j + this.ny * k)]; }
  at(x, y, z) { x = x - PARK.x0 - 0.5; y = y - PARK.y0 - 0.5; z = z - PARK.z0 - 0.5; const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), a = x - i, b = y - j, c = z - k, f = (p, q, r) => this.cell(i + p, j + q, k + r); return (lerp(lerp(lerp(f(0, 0, 0), f(1, 0, 0), a), lerp(f(0, 1, 0), f(1, 1, 0), a), b), lerp(lerp(f(0, 0, 1), f(1, 0, 1), a), lerp(f(0, 1, 1), f(1, 1, 1), a), b), c)) / 24; }
  floor(x, z) { if (x < PARK.x0 + 1 || x > PARK.x1 - 1 || z < PARK.z0 + 1 || z > PARK.z1 - 1) return x > 200 || z < -130 ? SEA + 2.5 : 9; const i = Math.floor((x - PARK.x0) * 4), k = Math.floor((z - PARK.z0) * 4), g = this.w[(i + k * this.W.nx) * 4 + 1]; return g ? g / 14 - 4 + 0.75 : -1; }
  push(p, m = KEEP) { for (let n = 0; n < 5; n++) { const d = this.at(p.x, p.y, p.z); if (d >= m) break; const e = 0.6, gx = this.at(p.x + e, p.y, p.z) - this.at(p.x - e, p.y, p.z), gy = this.at(p.x, p.y + e, p.z) - this.at(p.x, p.y - e, p.z), gz = this.at(p.x, p.y, p.z + e) - this.at(p.x, p.y, p.z - e), l = Math.hypot(gx, gy, gz); if (l < 1e-3) { p.y += 0.5; continue; } const k = (m - d) / l; p.x += gx * k; p.y += gy * k; p.z += gz * k; } p.y = Math.max(p.y, this.floor(p.x, p.z)); return p; }
  sweep(p, q) { const d = V().subVectors(q, p), n = Math.min(400, Math.max(1, Math.ceil(d.length() / 0.35))); d.divideScalar(n); for (let i = 0; i < n; i++) { p.add(d); this.push(p); } return p; }
}
const sph = (v, r, a, e) => v.set(Math.sin(a) * Math.cos(e) * r, Math.sin(e) * r, Math.cos(a) * Math.cos(e) * r);
export class Controls {
  constructor(cam, el, field) {
    this.cam = cam; this.field = field; this.T = V(); this.T1 = V(); this.P = V(); this.s = { a: 0, e: 0, r: 1 }; this.g = { a: 0, e: 0, r: 1 }; this.tilt = 0; this.fov = 45; this.fly = null; this.on = true; this.moved = 0;
    let id = null, x = 0, y = 0, btn = 0; el.addEventListener('contextmenu', e => e.preventDefault());
    el.addEventListener('pointerdown', e => { if (!this.on) return; id = e.pointerId; x = e.clientX; y = e.clientY; btn = e.button; el.setPointerCapture(id); el.style.cursor = 'grabbing'; });
    el.addEventListener('pointermove', e => { if (id !== e.pointerId || !this.on || this.fly) { x = e.clientX; y = e.clientY; return; } const dx = e.clientX - x, dy = e.clientY - y; x = e.clientX; y = e.clientY; const k = 1 / el.clientHeight; if (btn === 0) { this.g.a -= dx * k * 3.4; this.g.e += dy * k * 2.6; } else this.pan(-dx * k, dy * k); this.limit(); this.moved = performance.now(); });
    const up = e => { if (id === e.pointerId) { id = null; el.style.cursor = 'grab'; } }; el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.style.cursor = 'grab';
    el.addEventListener('wheel', e => { e.preventDefault(); if (!this.on || this.fly) return; this.g.r *= Math.exp(clamp(e.deltaY * (e.deltaMode ? 33 : 1), -240, 240) * 0.00125); this.limit(); this.moved = performance.now(); }, { passive: false });
  }
  pan(u, v) { const h = 2 * this.s.r * Math.tan(this.fov * R / 2), a = this.s.a, f = Math.max(0.35, Math.sin(Math.max(this.s.e, 0.3))); this.T1.x += (Math.cos(a) * u - Math.sin(a) * v / f) * h * 1.0; this.T1.z += (-Math.sin(a) * u - Math.cos(a) * v / f) * h * 1.0; }
  limit() { const v = this.v, g = this.g; g.r = clamp(g.r, v.r[0], v.r[1]); g.e = clamp(g.e, v.el[0] * R, v.el[1] * R); if (v.yaw) g.a = clamp(g.a, v.a0 - v.yaw * R, v.a0 + v.yaw * R); const dx = this.T1.x - v.t[0], dz = this.T1.z - v.t[2], l = Math.hypot(dx, dz); if (l > v.pan) { this.T1.x = v.t[0] + dx / l * v.pan; this.T1.z = v.t[2] + dz / l * v.pan; } }
  static pose(v) { const d = V(...v.p).sub(V(...v.t)), r = d.length(); return { r, a: Math.atan2(d.x, d.z), e: Math.asin(d.y / r) }; }
  jump(v) { this.v = v; const q = Controls.pose(v); v.a0 = q.a; Object.assign(this.s, q); Object.assign(this.g, q); this.T.set(...v.t); this.T1.copy(this.T); this.P.set(...v.p); this.fov = v.fov; this.tilt = v.tilt || 0; this.fly = null; this.apply(); }
  look(P, T, tilt, fov) { const c = this.cam; c.position.copy(P); c.up.set(0, 1, 0); c.lookAt(T); c.rotateX(tilt * R); c.fov = fov; c.updateProjectionMatrix(); c.updateMatrixWorld(); }
  apply() { this.look(this.P, this.T, this.tilt, this.fov); }
  // 飞往另一观景点：位置走三次贝塞尔，中段抬高到能避开沿途一切物体
  goto(v) {
    const P0 = this.P.clone(), P3 = V(...v.p), dir = this.cam.getWorldDirection(V()), T0 = this.T.clone(), T3 = V(...v.t), D = Math.hypot(P3.x - P0.x, P3.z - P0.z); let h = 5 + D * 0.16; const q = V(), at = (k, o) => { const a = 1 - k; return o.set(0, 0, 0).addScaledVector(P0, a * a * a).addScaledVector(q.set(P0.x + (P3.x - P0.x) * 0.10, P0.y + h, P0.z + (P3.z - P0.z) * 0.10), 3 * a * a * k).addScaledVector(q.set(P3.x - (P3.x - P0.x) * 0.10, P3.y + h, P3.z - (P3.z - P0.z) * 0.10), 3 * a * k * k).addScaledVector(P3, k * k * k); };
    const o = V(); for (let n = 0; n < 14; n++) { let hit = 0; for (let k = 0.06; k < 0.95; k += 0.015) { at(k, o); if (this.field.at(o.x, o.y, o.z) < 1.4) hit++; } if (!hit) break; h += 6; }
    this.fly = { v, at, t: 0, dur: clamp(1.15 + D / 105, 1.3, 3.2), T0, T3, dir, tilt0: this.tilt, fov0: this.fov }; this.v = v; v.a0 = Controls.pose(v).a;
  }
  update(dt) {
    const f = this.fly; if (f) { f.t = Math.min(1, f.t + dt / f.dur); const k = f.t, e = k * k * k * (k * (6 * k - 15) + 10), e2 = ss(0.02, 0.9, k); f.at(e, this.P); this.T.lerpVectors(f.T0, f.T3, e2); this.tilt = lerp(f.tilt0, f.v.tilt || 0, e); this.fov = lerp(f.fov0, f.v.fov, e); this.apply(); if (k >= 1) this.jump(f.v); return; }
    const k = 1 - Math.exp(-dt * 9), s = this.s, g = this.g; s.a += (g.a - s.a) * k; s.e += (g.e - s.e) * k; s.r += (g.r - s.r) * k; this.T.lerp(this.T1, k); const q = sph(V(), s.r, s.a, s.e).add(this.T); if (q.distanceToSquared(this.P) > 1e-8) { this.field.sweep(this.P, q); if (this.P.distanceTo(q) > 0.02) { const d = this.P.clone().sub(this.T), r = d.length(); let a = Math.atan2(d.x, d.z); a += TAU * Math.round((s.a - a) / TAU); s.r = r; s.a = a; s.e = Math.asin(clamp(d.y / r, -1, 1)); g.a = lerp(g.a, a, 0.5); g.e = lerp(g.e, s.e, 0.5); g.r = lerp(g.r, r, 0.5); } } this.apply();
  }
}
