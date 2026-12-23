// 天气与事件导演：阵风、云影、雨势、彩虹、天暗亮灯、渔船出港。固定步长、种子随机，同一时刻只安排一件显眼的事
import { Rng, smooth, lerp, clamp } from '../core/util.js';
import { U } from '../render/pipeline.js';
const GD = U.uGustDir.value, CD = U.uCloudDir.value;
export const DUR = { gust: 16, cloud: 27, dark: 27, lull: 58, boat: 86, dense: 16 };
export class Env {
  constructor() { this.reset(1); }
  reset(seed, script = null) {
    this.R = new Rng(seed); this.t = 0; this.script = script ? script.map(e => ({ ...e })) : null; this.ev = []; this.next = 4; this.queue = ['gust', 'boat', 'lull', 'cloud', 'gust', 'dense', 'dark']; this.last = ''; this.tDark = 0; this.seen = {}; this.base = seed * .37; this.rain = .66; this.hooks = [];
    this.lullEnd = -1; this.boatTrip = null; this.catGo = false; this.calc();
  }
  start(type, t = this.t, o = {}) { const e = { type, t0: t, k: this.R.r(.85, 1.1), ...o }; this.ev.push(e); this.hooks.push(e); this.last = type; return e; }
  step(dt) {
    this.t += dt; const t = this.t; this.ev = this.ev.filter(e => t - e.t0 < (e.dur || DUR[e.type] || 4));
    if (this.script) { while (this.script.length && this.script[0].t <= t) { const e = this.script.shift(); this.start(e.type, e.t, e); } }
    else if (t >= this.next) { let ty = this.queue.shift(); if (!ty) { const w = [['gust', 3], ['cloud', 2.2], ['lull', 2], ['boat', 1.5], ['dense', 1], ['dark', t - this.tDark > 300 ? .3 : 0]].filter(q => q[0] !== this.last).map(([k, w]) => [k, w * Math.min(4, (t - (this.seen[k] || 0)) / 90)]); /* 越久没出现的事越容易轮到 */ let s = this.R.r(w.reduce((a, q) => a + q[1], 0)); ty = w[0][0]; for (const q of w) { s -= q[1]; if (s <= 0) { ty = q[0]; break; } } } if (ty === 'dark') this.tDark = t; this.seen[ty] = t; this.start(ty); this.next = t + DUR[ty] + this.R.r(3, 8); }
    this.calc();
  }
  get(type) { return this.ev.find(e => e.type === type); }
  calc() {
    const t = this.t; let r = .64 + .17 * Math.sin(t * .071 + this.base) + .08 * Math.sin(t * .19 + this.base * 2); let bow = 0; const L = this.get('lull'), D = this.get('dark'), S = this.get('dense'), G = this.get('gust'), C = this.get('cloud');
    if (L) { const a = t - L.t0, d = L.dur || DUR.lull; const k = smooth(0, 6, a) * (1 - smooth(d - 7, d, a)); r = lerp(r, .13, k); bow = smooth(5, 12, a) * (1 - smooth(d - 16, d - 6, a)); } if (S) { const a = t - S.t0; r = lerp(r, .98, smooth(0, 5, a) * (1 - smooth(11, 16, a))); }
    this.dark = 0; if (D) { const a = t - D.t0; this.dark = .50 * smooth(0, 6, a) * (1 - smooth(19, 27, a)); r = lerp(r, .85, this.dark * 1.6); this.lampK = smooth(7, 9, a) * (1 - smooth(17, 20, a)); this.lampA = a * 1.15; } else this.lampK = 0;
    if (G) { r = Math.min(1, r + .12 * smooth(1, 5, t - G.t0) * (1 - smooth(9, 15, t - G.t0))); this.gx = 9.2 * (t - G.t0); this.gs = (G.s || 1) * .95; } else { this.gx = -100; this.gs = 0; }
    if (C) { this.cx = (C.v || 6.2) * (t - C.t0); this.cy = this.cx - 58; this.cs = .86; } else { this.cx = this.cy = -200; this.cs = 0; } this.rain = clamp(r); this.bow = bow;
  }
  gustAt(x, z) { const f = this.gx - (x * GD.x + z * GD.y + 32); return this.gs * smooth(0, 6, f) * (1 - smooth(22, 42, f)); }
  windAt(x, z) { return .20 + .08 * Math.sin(this.t * .55 + x * .13) + .06 * Math.sin(this.t * .91 + z * .17) + this.gustAt(x, z); }
  waveH(x, z) { const t = this.t; return (.026 * Math.sin(x * .62 + z * .35 + t * .92) + .021 * Math.sin(-x * .41 + z * .88 - t * 1.13) + .014 * Math.sin(x * 1.33 - z * .92 + t * 1.71) + .009 * Math.sin(x * 2.1 + z * 1.7 - t * 2.3)) * (1 + 1.4 * this.gustAt(x, z)); }
  apply(t) { U.uTime.value = t; U.uDark.value = this.dark; U.uRain.value = this.rain; U.uRainbow.value = this.bow; U.uGust.value.set(this.gx, this.gs, 22, 0); U.uCloud.value.set(this.cx, this.cy, this.cs, 0); }
}
