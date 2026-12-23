// 观景点镜头：拖拽环绕、滚轮推近（朝鼠标所指处）、右键平移；切换时沿空路平滑移过去
import { v3, clamp, lerp, mod, TAU } from '../core/util.js';

const D2R = Math.PI / 180, dirOf = (az, el) => [Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)];
const wrap = (a) => mod(a + Math.PI, TAU) - Math.PI, ease = (u) => u * u * u * (u * (u * 6 - 15) + 10);

export class Rig {
  constructor(cam, el, space, views) {
    this.cam = cam; this.el = el; this.sp = space; this.fly = null; this.i = 0; this.on = true; this.v0 = [0, 0, 0]; this.last = null;
    this.V = views.map((v) => { const d = v3.sub(v.pos, v.look), L = v3.len(d), az = Math.atan2(d[0], d[2]), e = Math.asin(d[1] / L); return { ...v, c: v.look.slice(), D: L, A: az, E: e, az: v.az.map((a) => az + a * D2R), el: v.el.map((a) => a * D2R), r: v.r ?? 0.28 }; });
    this.home(0); this.bind();
  }
  get view() { return this.V[this.i]; }
  home(i) { const v = this.V[i]; this.i = i; this.s = { az: v.A, el: v.E, d: v.D, c: v.c.slice(), fov: v.fov }; this.g = { az: v.A, el: v.E, d: v.D, c: v.c.slice() }; }
  posOf(s) { return v3.mad(s.c, dirOf(s.az, s.el), s.d); }

  // ---- 切换 ----
  go(i) {
    i = mod(i, this.V.length); if (i === this.i && !this.fly) { const v = this.view; this.g = { az: v.A, el: v.E, d: v.D, c: v.c.slice() }; return; }
    const from = this.pose(), v = this.V[i]; this.home(i); const p = this.fix(this.posOf(this.s)) || this.posOf(this.s), path = this.sp.path(from.p, p), dy = wrap(v.A - from.az), T = clamp(1.25 + 0.42 * Math.sqrt(path.len) + 0.28 * Math.abs(dy), 1.5, 4.2);
    this.fly = { path, from, to: { p, az: v.A, el: v.E, fov: v.fov }, dy, T, t: 0, v0: this.v0.slice() }; this.onview && this.onview(i);
  }
  pose() { return this.now || { p: this.posOf(this.s), az: this.s.az, el: this.s.el, fov: this.s.fov }; }

  // ---- 约束 ----
  fix(p) { return this.sp.dist(...p) >= this.view.r ? p : this.sp.push(p, this.view.r); }
  // 室内：从中心往镜头方向走，遇到墙或拉门就停在它前面，保证视线不断
  reach(s) { const v = this.view; if (!v.room) return s.d; const f = dirOf(s.az, s.el), m = v.r * 0.85; let t = Math.min(v.d[0], s.d); while (t < s.d) { const q = this.sp.dist(...v3.mad(s.c, f, t)); if (q < m) return Math.max(v.d[0], t - 0.08); t += Math.max(0.05, (q - m) * 0.9); } return s.d; }
  limit(s) { const v = this.view; s.az = clamp(s.az, ...v.az); s.el = clamp(s.el, ...v.el); s.d = clamp(s.d, ...v.d); const o = v3.sub(s.c, v.c), l = v3.len(o); if (l > v.pan) s.c = v3.mad(v.c, o, v.pan / l); return s; }

  update(dt) {
    const P0 = this.now && this.now.p; let q;
    if (this.fly) {
      const f = this.fly; f.t += dt; const u = clamp(f.t / f.T), e = ease(u), p = f.path.at(e), k = f.t * Math.exp(-4.5 * f.t); q = { p: v3.mad(p, f.v0, k * (1 - u)), az: f.from.az + f.dy * e, el: lerp(f.from.el, f.to.el, e), fov: lerp(f.from.fov, f.to.fov, e) };
      if (u >= 1) this.fly = null;
    } else {
      const s = this.s, g = this.limit(this.g), k = 1 - Math.exp(-dt * 9), bak = { az: s.az, el: s.el, d: s.d, c: s.c.slice() }; s.az = lerp(s.az, g.az, k); s.el = lerp(s.el, g.el, k); s.d = Math.exp(lerp(Math.log(s.d), Math.log(g.d), k)); s.c = v3.lerp(s.c, g.c, k); s.fov = this.view.fov;
      const far = this.reach(s); if (far < s.d - 1e-3) { s.d = lerp(s.d, far, 1 - Math.exp(-dt * 16)); g.d = Math.min(g.d, Math.max(far, s.d)); }
      const want = this.posOf(s), p = this.fix(want);
      if (!p) { Object.assign(s, bak); Object.assign(g, { ...bak, c: bak.c.slice() }); }
      else if (v3.dist(p, want) > 1e-4) { // 贴着物体滑开，再换算回环绕参数
        const d = v3.sub(p, s.c), L = Math.max(0.05, v3.len(d)); s.d = L; s.az += wrap(Math.atan2(d[0], d[2]) - s.az); s.el = Math.asin(clamp(d[1] / L, -1, 1)); g.az = lerp(g.az, s.az, 0.5); g.el = lerp(g.el, s.el, 0.5); g.d = lerp(g.d, s.d, 0.5);
      }
      q = { p: this.posOf(s), az: s.az, el: s.el, fov: s.fov };
    }
    if (P0 && dt > 0) this.v0 = v3.lerp(this.v0, v3.mul(v3.sub(q.p, P0), 1 / dt), 0.4); this.now = q; this.apply(q);
  }
  apply(q) { const c = this.cam, d = dirOf(q.az, q.el); c.position.set(...q.p); c.up.set(0, 1, 0); c.fov = q.fov; c.near = 0.06; c.lookAt(q.p[0] - d[0], q.p[1] - d[1], q.p[2] - d[2]); }

  // ---- 鼠标 ----
  ray(e) { const R = this.el.getBoundingClientRect(), x = ((e.clientX - R.left) / R.width) * 2 - 1, y = 1 - ((e.clientY - R.top) / R.height) * 2, q = this.now, f = v3.mul(dirOf(q.az, q.el), -1), r = v3.norm(v3.cross(f, [0, 1, 0])), u = v3.cross(r, f), t = Math.tan((q.fov * D2R) / 2); return v3.norm(v3.add(f, v3.add(v3.mul(r, x * t * (R.width / R.height)), v3.mul(u, y * t)))); }
  bind() {
    const E = this.el; let b = null;
    E.addEventListener('pointerdown', (e) => { if (!this.on || this.fly) return; b = { x: e.clientX, y: e.clientY, pan: e.button !== 0 || e.shiftKey }; try { E.setPointerCapture(e.pointerId); } catch { /* 合成事件没有指针 */ } E.classList.add('drag'); });
    E.addEventListener('pointermove', (e) => {
      if (!b || this.fly) return; const dx = e.clientX - b.x, dy = e.clientY - b.y, g = this.g, H = E.clientHeight; b.x = e.clientX; b.y = e.clientY;
      if (b.pan) { const k = (2 * this.s.d * Math.tan((this.s.fov * D2R) / 2)) / H, f = v3.mul(dirOf(g.az, g.el), -1), r = v3.norm(v3.cross(f, [0, 1, 0])), u = v3.cross(r, f); g.c = v3.add(g.c, v3.add(v3.mul(r, -dx * k), v3.mul(u, dy * k))); } else { g.az -= (dx / H) * 3.0; g.el += (dy / H) * 2.4; }
      this.limit(g);
    });
    const up = () => { b = null; E.classList.remove('drag'); }; E.addEventListener('pointerup', up); E.addEventListener('pointercancel', up); E.addEventListener('contextmenu', (e) => e.preventDefault()); E.addEventListener('dblclick', () => this.on && !this.fly && this.go(this.i));
    E.addEventListener('wheel', (e) => {
      e.preventDefault(); if (!this.on || this.fly) return; const v = this.view, g = this.g, y = clamp(e.deltaMode === 1 ? e.deltaY * 32 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY, -240, 240), d = clamp(g.d * Math.exp(y * 0.0013), ...v.d), k = d / g.d;
      if (k < 1) { const r = this.ray(e), t = this.sp.hit(this.now.p, r); if (t !== null) { const h = v3.mad(this.now.p, r, t); g.c = v3.lerp(g.c, h, 1 - k); } }   // 推近：鼠标指着的东西留在鼠标下
      else if (g.d < v.D) g.c = v3.lerp(g.c, v.c, clamp((d - g.d) / (v.D - g.d))); // 拉远：中心慢慢回到这一处原来的位置
      g.d = d; this.limit(g);
    }, { passive: false });
  }
}
