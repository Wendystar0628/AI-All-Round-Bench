// 观景点与镜头控制：拖拽环绕、滚轮缩放、右键平移；切换观景点时绕着机甲平滑飞过去
import * as THREE from 'three';

const D = Math.PI / 180;
/** c 环绕中心，az 方位（0 = 正前方，正向 = 画面右），el 仰角，r 距离，fov；az/el/r 的范围；pan 平移半径 */
export const VIEWS = [
  { id: 'full', name: '全景', c: [2, 31, 0], az: -22.8, el: -13.1, r: 106, fov: 42, AZ: [-112, 112], EL: [-17, 58], R: [48, 170], pan: 14 },
  { id: 'head', name: '头部与护领', c: [.4, 54.8, 2.2], az: -31, el: 6, r: 20, fov: 34, AZ: [-150, 150], EL: [-28, 66], R: [7, 42], pan: 4 },
  { id: 'core', name: '核动力炉', c: [1.2, 45.4, 8.6], az: -15, el: 6, r: 25, fov: 36, AZ: [-84, 84], EL: [-40, 55], R: [7.5, 48], pan: 5 },
  { id: 'armR', name: '右臂与手', c: [-17, 28.5, 3], az: -42, el: 3, r: 34, fov: 40, AZ: [-165, 30], EL: [-30, 60], R: [9, 60], pan: 13 },
  { id: 'armL', name: '左臂与链锯剑', c: [19, 23, 6], az: 42, el: -6, r: 38, fov: 42, AZ: [-30, 165], EL: [-28, 60], R: [9, 64], pan: 15 },
  { id: 'wing', name: '肩甲与弧形翼板', c: [12, 50.5, -1], az: 36, el: 15, r: 31, fov: 38, AZ: [-60, 190], EL: [-28, 68], R: [9, 54], pan: 9 },
  { id: 'back', name: '背部', c: [0, 42.5, -4], az: 209, el: 10, r: 46, fov: 42, AZ: [98, 262], EL: [-32, 62], R: [12, 74], pan: 10 },
  { id: 'hips', name: '腰腹与骨盆', c: [0, 30.5, 2], az: -36, el: 4, r: 30, fov: 38, AZ: [-125, 125], EL: [-35, 48], R: [10, 52], pan: 7 },
  { id: 'legs', name: '腿部与海浪', c: [0, 8.5, 0], az: -43, el: -5, r: 41, fov: 46, AZ: [-140, 140], EL: [-12, 48], R: [14, 74], pan: 9 },
  { id: 'port', name: '港口', c: [30, 13, -78], az: -50, el: 10.6, r: 168, fov: 44, AZ: [-84, 66], EL: [3, 66], R: [58, 220], pan: 60 },
  { id: 'heli', name: '直升机视角', c: [8, 22, -26], az: 36, el: 31, r: 150, fov: 44, AZ: [-70, 86], EL: [16, 72], R: [72, 210], pan: 26 },
];

const sm5 = x => x <= 0 ? 0 : x >= 1 ? 1 : x * x * x * (x * (x * 6 - 15) + 10), clamp = (v, a, b) => Math.min(b, Math.max(a, v)), wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

export class Rig {
  constructor(resolve) {
    this.resolve = resolve; this.i = 0; this.cam = new THREE.PerspectiveCamera(42, 16 / 9, 0.3, 3200); this.goal = this.home(0); this.cur = { ...this.goal }; this.fly = null;
    this.p = new THREE.Vector3(); this.q = new THREE.Vector3(); this.fov = 42; this.vp = new THREE.Vector3(); this.vq = new THREE.Vector3(); this.push = new THREE.Vector3(); this.first = true; this.onview = null;
  }
  home(i) { const v = VIEWS[i]; return { az: v.az * D, el: v.el * D, lr: Math.log(v.r), x: 0, y: 0, z: 0 }; }
  select(i) {
    i = (i + VIEWS.length) % VIEWS.length; const same = i === this.i; if (same && !this.moved()) return; this.i = i; const h = this.home(i);
    this.fly = { u: 0, p0: this.p.clone(), q0: this.q.clone(), f0: this.fov, vp: this.vp.clone().clampLength(0, 60), vq: this.vq.clone().clampLength(0, 60), t: 0, T: 0, dphi: null }; this.goal = h; this.cur = { ...h };
    const e = this.pose(this.cur, new THREE.Vector3(), new THREE.Vector3()); this.fly.T = clamp(1.7 + e.p.distanceTo(this.p) / 62, 1.8, 3.6); this.onview?.(i);
  }
  moved() { const h = this.home(this.i); return Object.keys(h).some(k => Math.abs(h[k] - this.goal[k]) > 1e-3); }
  pose(s, p, q) { const v = VIEWS[this.i], r = Math.exp(s.lr), ce = Math.cos(s.el); q.set(v.c[0] + s.x, v.c[1] + s.y, v.c[2] + s.z); p.set(q.x + r * Math.sin(s.az) * ce, q.y + r * Math.sin(s.el), q.z + r * Math.cos(s.az) * ce); return { p, q }; }
  rotate(dx, dy, h) { const v = VIEWS[this.i], g = this.goal, k = (.55 + .45 * v.fov / 42) * Math.PI / h; g.az = clamp(g.az - dx * k, v.AZ[0] * D, v.AZ[1] * D); g.el = clamp(g.el + dy * k * .8, v.EL[0] * D, v.EL[1] * D); }
  zoom(d) { const v = VIEWS[this.i]; this.goal.lr = clamp(this.goal.lr + d, Math.log(v.R[0]), Math.log(v.R[1])); }
  pan(dx, dy, h) {
    const v = VIEWS[this.i], g = this.goal, k = 2 * Math.tan(this.fov * D / 2) * Math.exp(g.lr) / h, a = g.az, e = g.el; const rx = Math.cos(a), rz = -Math.sin(a), ux = -Math.sin(a) * Math.sin(e), uy = Math.cos(e), uz = -Math.cos(a) * Math.sin(e);
    g.x += (-rx * dx + ux * dy) * k; g.y += uy * dy * k; g.z += (-rz * dx + uz * dy) * k; const L = Math.hypot(g.x, g.y * 1.15, g.z); if (L > v.pan) { const s = v.pan / L; g.x *= s; g.y *= s; g.z *= s; } g.y = Math.max(g.y, 1.5 - v.c[1]);
  }
  update(dt, t) {
    const c = this.cur, g = this.goal, a = 1 - Math.exp(-dt / .11), b = 1 - Math.exp(-dt / .14); for (const k in c) c[k] += (g[k] - c[k]) * (k === 'lr' ? b : a);
    const v = VIEWS[this.i], P = new THREE.Vector3(), Q = new THREE.Vector3(); this.pose(c, P, Q); let fov = v.fov;
    if (this.fly) {
      const f = this.fly; f.t += dt; const w = sm5(f.t / f.T), k = .4 * (1 - Math.exp(-f.t / .4)); if (f.t >= f.T) this.fly = null; else {
        const A = f.p0.clone().addScaledVector(f.vp, k), B = f.q0.clone().addScaledVector(f.vq, k); const pa = Math.atan2(A.x, A.z), pb = Math.atan2(P.x, P.z); let d = wrap(pb - pa); if (f.dphi === null) f.dphi = d; else if (Math.abs(d - f.dphi) > Math.PI) d += d < f.dphi ? 2 * Math.PI : -2 * Math.PI;
        const ra = Math.hypot(A.x, A.z), rb = Math.hypot(P.x, P.z); let rr = ra + (rb - ra) * w; const need = 38, turn = clamp((Math.abs(d) - .6) / 1.0, 0, 1); rr += Math.max(0, need - rr) * Math.sin(Math.PI * w) ** 2 * turn; const ph = pa + d * w, y = A.y + (P.y - A.y) * w;
        // 近乎不转时直接走直线，避免绕极点打转
        const s = clamp(Math.abs(d) * Math.min(ra, rb) / 12, 0, 1); P.set(A.x + (P.x - A.x) * w, y, A.z + (P.z - A.z) * w).lerp(new THREE.Vector3(Math.sin(ph) * rr, y, Math.cos(ph) * rr), s * s * (3 - 2 * s)); Q.lerpVectors(B, Q, w); fov = f.f0 + (fov - f.f0) * w; }
    }
    const R = P.clone(); this.resolve(R, t); const off = R.sub(P); if (this.first) this.push.copy(off); else this.push.lerp(off, 1 - Math.exp(-dt / .07)); P.add(this.push); this.resolve(P, t);
    if (!this.first && dt > 0) { this.vp.copy(P).sub(this.p).divideScalar(dt); this.vq.copy(Q).sub(this.q).divideScalar(dt); } this.p.copy(P); this.q.copy(Q); this.fov = fov; this.first = false;
    const m = this.cam; m.position.copy(P); m.up.set(0, 1, 0); m.lookAt(Q); return m;
  }
  /** 窄窗口时放宽视角，保证主体不被裁掉 */
  aspect(w, h) { const as = w / h, m = this.cam; m.aspect = as; m.fov = as >= 1.6 ? this.fov : 2 * Math.atan(Math.tan(this.fov * D / 2) * Math.min(1.9, 1.6 / as)) / D; m.updateProjectionMatrix(); }
  bind(el) {
    let id = null, btn = 0, x = 0, y = 0; el.addEventListener('contextmenu', e => e.preventDefault());
    el.addEventListener('pointerdown', e => { if (id !== null) return; id = e.pointerId; btn = e.button; x = e.clientX; y = e.clientY; el.setPointerCapture(id); el.classList.add('drag'); });
    el.addEventListener('pointermove', e => { if (e.pointerId !== id) return; const dx = e.clientX - x, dy = e.clientY - y; x = e.clientX; y = e.clientY; if (btn === 0 && !e.shiftKey) this.rotate(dx, dy, el.clientHeight); else this.pan(dx, dy, el.clientHeight); });
    const up = e => { if (e.pointerId !== id) return; id = null; el.classList.remove('drag'); }; el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    el.addEventListener('wheel', e => { e.preventDefault(); const k = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? 400 : 1; this.zoom(clamp(e.deltaY * k, -240, 240) * .00115); }, { passive: false });
    el.addEventListener('dblclick', () => this.select(this.i));
  }
}
