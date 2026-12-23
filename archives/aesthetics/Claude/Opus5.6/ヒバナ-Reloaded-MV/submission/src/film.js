// 时间线：把 12 段的镜头排成一条，按时刻取镜头并绘制。
import { ensureArt, artReady, loadArt } from './core/assets.js';
import { DUR, clamp } from './core/time.js';
export class Film {
  constructor(segs) {
    this.shots = segs.flat().sort((a, b) => a.t0 - b.t0); this.by = new Map(this.shots.map((s, i) => { s.i = i; return [s.id, s]; }));
    for (let i = 0; i < this.shots.length; i++) { const s = this.shots[i], n = this.shots[i + 1]; s.t1 = s.t1 ?? (n ? n.t0 : DUR); s.art ||= []; }
  }
  at(t) { let lo = 0, hi = this.shots.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (this.shots[m].t0 <= t + 1e-6) lo = m; else hi = m - 1; } return this.shots[lo]; }
  init(g, s) { if (s._ok) return; s._ok = true; s.init?.(g); }
  draw(g, id, t) { const s = this.by.get(id); this.init(g, s); s.render(g, t, { t0: s.t0, t1: s.t1, lt: t - s.t0, d: s.t1 - s.t0, u: clamp((t - s.t0) / (s.t1 - s.t0)) }); }
  render(g, t) { t = clamp(t, 0, DUR); g.film = this; const s = this.at(t); if (s && t < s.t0) t = s.t0; g.begin(t, null); if (s) this.draw(g, s.id, t); g.end(); return s; }
  /** 该时刻要用的插画：本镜 art + also（引用到的其它镜头）的 art */
  needs(t) { return this.artOf(this.at(t)); }
  artOf(s) { return !s ? [] : s.also ? [...new Set([...s.art, ...s.also.flatMap(id => this.by.get(id)?.art || [])])] : s.art; }
  ready(t) { return artReady(this.needs(t)); }
  ensure(t) { return ensureArt(this.needs(t)); }
  /** 预取：从 t 起 ahead 秒内要用到的插画，按出现顺序 */
  prefetch(t, ahead = 9, max = 3) { let n = 0; const s0 = this.at(t); for (let i = s0.i; i < this.shots.length && this.shots[i].t0 < t + ahead; i++) for (const id of this.artOf(this.shots[i])) { if (!artReady([id])) { loadArt(id); if (++n >= max) return; } } }
}
