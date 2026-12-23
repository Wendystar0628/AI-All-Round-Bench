// 视图操作与 Blender 一致：中键环绕、Shift+中键平移、滚轮缩放
import * as THREE from 'three';
const V = THREE.Vector3;
export class CameraRig {
  constructor() { this.cam = new THREE.PerspectiveCamera(30, 1, 0.2, 400); this.s = { x: 11, y: 0, z: 7, yaw: 0, pitch: 0.95, dist: 30 }; this.goal = { ...this.s }; this.shake = 0; this.free = false; this.insets = { l: 0, r: 0, t: 0, b: 0 }; this.w = 1; this.h = 1; this.lag = 0.0001; }
  setSize(w, h) { this.w = w; this.h = h; this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); if (!this.free && this.g) this.home(true); }
  setMap(g) { this.g = g; this.home(true); }
  setInsets(i) { this.insets = i; if (!this.free && this.g) this.home(false); }
  place(s, cam = this.cam) { const cp = Math.cos(s.pitch); cam.position.set(s.x + Math.sin(s.yaw) * cp * s.dist, s.y + Math.sin(s.pitch) * s.dist, s.z + Math.cos(s.yaw) * cp * s.dist); cam.up.set(0, 1, 0); cam.lookAt(s.x, s.y, s.z); cam.updateMatrixWorld(); }
  // 让整张地图连同出入口标签落在界面空出的区域内，并避开四角面板
  fit(pitch = 0, yaw = 0, pad = 1) {
    const g = this.g, I = this.insets, key = [g.def.id, this.w, this.h, pitch, yaw, pad, JSON.stringify(I)].join(); if (this.fk === key) return { ...this.fv }; this.fk = key;
    const solve = pit => {
      const th = Math.tan(this.cam.fov * Math.PI / 360), k0 = this.h / 2 / th, W = this.w, H = this.h, r = I.rem || 16, pts = [], sp = Math.sin(pit), cp = Math.cos(pit), sy = Math.sin(yaw), cy = Math.cos(yaw);
      for (const q of g.cells) if (q.t !== '.' && (q.x < 3 || q.x > g.w - 4 || q.y < 3 || q.y > g.h - 4)) pts.push([q.x + Math.sign(q.x - g.w / 2) * 0.6, q.y < 3 ? 0.9 : 0, q.y + Math.sign(q.y - g.h / 2) * 0.6, 0.4, 0.4, 0.4]);
      if (I.rem) for (const e of g.entries) pts.push([e.x, 1.7, e.y, 5, 1.8, 0]); for (const e of this.cores || []) { for (const d of [-1.9, 1.9]) pts.push([e.x + d, 0, e.z, 0, 0, 0]); if (I.rem) pts.push([e.x, 0.2, e.z + 1.25, 5, 0, 1.9]); }
      const L = I.l, R = W - I.r, T = I.t, B = H - I.b, bx = I.boxes || [];
      const ok = (x, z, d) => { let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const p of pts) { const ax = p[0] - x, az = p[2] - z, u = ax * cy - az * sy, f = ax * sy + az * cy, dep = d - (p[1] * sp + f * cp), v = p[1] * cp - f * sp; if (dep < 1) return null; const X = W / 2 + u / dep * k0 / pad, Y = H / 2 - v / dep * k0 / pad, a0 = X - p[3] * r, a1 = X + p[3] * r, b0 = Y - p[4] * r, b1 = Y + p[5] * r; if (a0 < L || a1 > R || b0 < T || b1 > B) return null; for (const b of bx) if (a1 > b[0] && a0 < b[2] && b1 > b[1] && b0 < b[3]) return null; if (a0 < x0) x0 = a0; if (a1 > x1) x1 = a1; if (b0 < y0) y0 = b0; if (b1 > y1) y1 = b1; } return Math.abs((x0 + x1) / 2 - (L + R) / 2) + 0.6 * Math.abs((y0 + y1) / 2 - (T + B) / 2); };
      const cx = (g.w - 1) / 2, cz = (g.h - 1) / 2, find = d => { let best = null, bs = 1e9; for (let i = -16; i <= 16; i++) for (let j = -12; j <= 12; j++) { const x = cx + i * 0.4, z = cz + j * 0.45, q = ok(x, z, d); if (q != null && q < bs) { bs = q; best = [x, z]; } } return best; };
      let lo = 14, hi = 80, b = null; for (let k = 0; k < 10; k++) { const m = (lo + hi) / 2, f = find(m); if (f) { hi = m; b = f; } else lo = m; } hi *= 1.045; b = find(hi) || b; return { x: b ? b[0] : cx, y: 0, z: b ? b[1] : cz, yaw, pitch: pit, dist: hi };
    };
    let s; if (pitch) s = solve(pitch); else { s = solve(0.8); const q = solve(0.96); if (Math.sin(0.96) / q.dist ** 2 > 1.03 * Math.sin(0.8) / s.dist ** 2) s = q; } this.fv = s; return { ...s };
  }
  // 菜单背景用：按矩形区域居中（每帧调用，开销小）
  fitBox(pitch, yaw, ins, pad = 1) {
    const g = this.g, c = this.box ||= new THREE.PerspectiveCamera(); c.fov = this.cam.fov; c.aspect = this.w / this.h; c.near = 0.2; c.far = 400; c.updateProjectionMatrix(); const pts = []; for (const q of g.cells) if (q.t !== '.' && (q.x < 2 || q.x > g.w - 3 || q.y < 2 || q.y > g.h - 3)) pts.push(new V(q.x, q.y < 3 ? 0.9 : 0, q.y)); for (const e of this.cores || []) for (const d of [-1.9, 1.9]) pts.push(new V(e.x + d, 0, e.z + 1));
    const s = { x: (g.w - 1) / 2, y: 0, z: (g.h - 1) / 2, yaw, pitch, dist: 30 }; const L = ins.l / this.w * 2 - 1, R = 1 - ins.r / this.w * 2, B = ins.b / this.h * 2 - 1, T = 1 - ins.t / this.h * 2;
    for (let k = 0; k < 16; k++) {
      this.place(s, c); let x0 = 9, x1 = -9, y0 = 9, y1 = -9; const v = new V(); for (const p of pts) { v.copy(p).project(c); x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y); }
      const sc = Math.max((x1 - x0) / (R - L), (y1 - y0) / (T - B)) * pad; s.dist *= Math.pow(sc, 0.8); const th = Math.tan(this.cam.fov * Math.PI / 360), ox = ((x0 + x1) / 2 - (L + R) / 2) * s.dist * th * this.cam.aspect, oy = ((y0 + y1) / 2 - (B + T) / 2) * s.dist * th / Math.sin(pitch);
      s.x += Math.cos(yaw) * ox - Math.sin(yaw) * oy; s.z += -Math.sin(yaw) * ox - Math.cos(yaw) * oy;
    } return s;
  }
  home(instant) { this.free = false; this.lag = 0.0004; this.goal = this.fit(); if (instant) this.s = { ...this.goal }; }
  clamp(q) { q.pitch = Math.min(1.55, Math.max(0.06, q.pitch)); q.dist = Math.min(75, Math.max(2.6, q.dist)); if (this.g) { q.x = Math.min(this.g.w + 6, Math.max(-7, q.x)); q.z = Math.min(this.g.h + 6, Math.max(-7, q.z)); q.y = Math.min(8, Math.max(-6, q.y)); } }
  orbit(dx, dy) { this.free = true; const q = this.goal; q.yaw -= dx * 0.0055; q.pitch += dy * 0.0055; this.clamp(q); }
  pan(dx, dy) { this.free = true; const q = this.goal, k = q.dist * Math.tan(this.cam.fov * Math.PI / 360) * 2 / this.h, e = this.cam.matrixWorld.elements; q.x -= (e[0] * dx - e[4] * dy) * k; q.y -= (e[1] * dx - e[5] * dy) * k; q.z -= (e[2] * dx - e[6] * dy) * k; this.clamp(q); }
  zoom(d) { this.free = true; this.goal.dist *= Math.pow(1.0013, d); this.clamp(this.goal); }
  update(dt, t = 0) { const k = 1 - Math.pow(this.lag, dt), a = this.s, b = this.goal; for (const n of ['x', 'y', 'z', 'yaw', 'pitch', 'dist']) a[n] += (b[n] - a[n]) * k; this.apply(dt, t); }
  apply(dt, t) { this.place(this.s); if (this.shake > 0.0005) { const m = this.shake * Math.min(1, this.s.dist / 20) * 0.22; this.cam.position.x += Math.sin(t * 71) * m; this.cam.position.y += Math.sin(t * 93 + 1) * m; this.cam.position.z += Math.sin(t * 83 + 2) * m; this.cam.updateMatrixWorld(); this.shake *= Math.pow(0.02, dt); } }
  project(x, y, z, o = {}) { const v = this._v || (this._v = new V()); v.set(x, y, z).project(this.cam); o.x = (v.x + 1) / 2 * this.w; o.y = (1 - v.y) / 2 * this.h; o.z = v.z; o.on = v.z < 1; return o; }
  ray(px, py) { const r = this._r || (this._r = new THREE.Raycaster()); r.setFromCamera(new THREE.Vector2(px / this.w * 2 - 1, 1 - py / this.h * 2), this.cam); return r.ray; }
  ground(px, py, y = 0) { const r = this.ray(px, py), t = (y - r.origin.y) / r.direction.y; return t > 0 ? { x: r.origin.x + r.direction.x * t, z: r.origin.z + r.direction.z * t } : null; }
}
