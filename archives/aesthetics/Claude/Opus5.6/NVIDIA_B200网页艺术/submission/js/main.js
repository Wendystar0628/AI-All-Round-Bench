import { Stage, U } from './core/stage.js';
import { Director } from './director.js';
import { User } from './user.js';
import { UI } from './ui/ui.js';
import { CHAPTERS, TOTAL } from './copy.js';
import { clamp, track, smoother } from './core/track.js';

const q = new URLSearchParams(location.search);
class App {
  constructor() {
    this.canvas = document.getElementById('gl'); this.user = new User(); this.stage = new Stage(this.canvas); this.dir = new Director(this.stage); this.ui = new UI(this);
    this.T = 0; this.S = 0; this.target = 0; this.jumping = null; this.exporting = false; this.scale = 1; this.ft = 16; this.last = 0; this.resize(); this.bind();
  }
  resize() { this.W = innerWidth; this.H = innerHeight; const dpr = this.exporting ? devicePixelRatio : Math.min(devicePixelRatio, 2) * this.scale; this.stage.resize(this.W * dpr, this.H * dpr); }
  bind() {
    addEventListener('resize', () => { const s = this.S; this.resize(); if (!this.exporting) { scrollTo(0, s * innerHeight); this.target = s; } });
    addEventListener('scroll', () => { if (!this.exporting && !this.jumping) this.target = scrollY / innerHeight; }, { passive: true });
    const stop = () => { if (this.jumping) { this.jumping = null; this.target = this.S; scrollTo(0, this.S * innerHeight); } };
    addEventListener('wheel', stop, { passive: true }); addEventListener('touchstart', stop, { passive: true });
    addEventListener('keydown', e => { if (['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', ' ', 'Home', 'End'].includes(e.key) && !e.target.closest?.('button')) stop(); });
    const c = this.canvas; let last = null; const P = this.user.pointer;
    c.addEventListener('pointerdown', e => { stop(); last = [e.clientX, e.clientY]; P.down = true; c.setPointerCapture(e.pointerId); this.dir.press?.(e.clientX, e.clientY, this.user, this.S); });
    addEventListener('pointermove', e => { P.x = e.clientX; P.y = e.clientY; P.on = 1; if (last) { this.dir.drag ? this.dir.drag(e.clientX - last[0], e.clientY - last[1], this.user, this.S) : this.user.rotate(e.clientX - last[0], e.clientY - last[1]); last = [e.clientX, e.clientY]; } });
    const up = e => { if (last) { this.dir.release?.(this.user, this.S); last = null; P.down = false; } }; addEventListener('pointerup', up); addEventListener('pointercancel', up); document.addEventListener('pointerleave', () => { P.on = 0; });
  }
  /** 章节跳转：沿原路快速走过去，途中任何滚动都可以接管 */
  jump(to) { to = clamp(to, 0, TOTAL); const from = this.S, dist = Math.abs(to - from); if (dist < .01) return; this.jumping = { from, to, t: 0, dur: Math.min(3.4, .9 + .55 * Math.sqrt(dist)) }; }
  tick(now) {
    if (this.exporting) return; requestAnimationFrame(t => this.tick(t)); const dt = clamp((now - this.last) / 1000, 0, .05); this.last = now; if (!dt) return; this.T += dt;
    if (this.jumping) { const j = this.jumping; j.t += dt; const k = clamp(j.t / j.dur); this.S = this.target = j.from + (j.to - j.from) * smoother(k); scrollTo(0, this.S * innerHeight); if (k >= 1) this.jumping = null; }
    else { this.S += (this.target - this.S) * (1 - Math.exp(-dt * 10)); if (Math.abs(this.target - this.S) < 2e-4) this.S = this.target; }
    this.user.step(dt, this.S); this.draw(); this.adapt(dt);
  }
  adapt(dt) { this.ft += (dt * 1000 - this.ft) * .04; this.cool = (this.cool || 0) + dt; if (this.cool < 2.5) return; if (this.ft > 21 && this.scale > .6) { this.scale = Math.max(.6, this.scale - .12); this.cool = 0; this.resize(); } }
  draw() { const st = this.dir.frame(clamp(this.S, 0, TOTAL), this.T, this.user, this.W, this.H); this.ui.update(this.S, st); this.dir.render(null); }
  /** 供检查用：直接摆到某一时刻 */
  at(S, T) { this.exporting = true; this.S = S; this.T = T; scrollTo(0, S * innerHeight); this.resize(); this.user.step(0, S); this.draw(); }
}
await document.fonts.load('30px Zhuque', '缝').catch(() => {});
const app = window.__app = new App(); const veil = document.getElementById('veil');
if (q.has('s')) { app.at(+q.get('s'), +(q.get('t') || 3.2)); veil.remove(); document.title = 'ready'; }
else { app.target = app.S = clamp(scrollY / innerHeight, 0, TOTAL); app.draw(); veil.remove(); requestAnimationFrame(t => { app.last = t; app.tick(t); }); }
