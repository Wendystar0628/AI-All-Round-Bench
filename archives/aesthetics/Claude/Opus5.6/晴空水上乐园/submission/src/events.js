// 大事件：造浪、大水桶、垂直发射、彩虹竞速、喷泉秀。每件事只由"开始时刻"决定，同一时刻最多一件。
import { WAVE_LEN } from '../shared/wave.js';
import { clamp, ss } from './util.js';
export const EV = { wave: 1, bucket: 2, speed: 3, race: 4, fountain: 5 };
export const LEN = { wave: WAVE_LEN + 1, bucket: 17, speed: 12.6, race: 15.4, fountain: 17 };
const CYCLE = 104, FIRST = 9, ORDER = ['fountain', 'bucket', 'speed', 'race'];
// 交互模式的导演：造浪按固定周期，其余事件在空档里依次发生；观看者刚到的观景点优先
export class Director {
  constructor() { this.s = { wave: FIRST - CYCLE, bucket: -200, speed: -200, race: -200, fountain: -200 }; this.cur = null; this.free = 0; this.i = 0; this.want = null; }
  focus(ev) { this.want = ev || null; }
  update(t) {
    const nw = FIRST + CYCLE * Math.max(0, Math.ceil((t - FIRST) / CYCLE - 1e-9)); this.next = nw; if (this.cur && t >= this.s[this.cur] + LEN[this.cur]) { this.free = t + 1.2; this.cur = null; }
    const lastW = nw - CYCLE; if (lastW > this.s.wave && t >= lastW) { this.s.wave = lastW; this.cur = 'wave'; } if (t >= nw && this.s.wave < nw) { this.s.wave = nw; this.cur = 'wave'; }
    if (!this.cur && t >= this.free) { let e = null; const fits = n => t + LEN[n] + 1 < nw; if (this.want && this.want !== 'wave' && t - this.s[this.want] > LEN[this.want] + 6 && fits(this.want)) e = this.want; else if (!(this.want && this.want !== 'wave' && t - this.s[this.want] < 45) || t > this.free + 7) for (let k = 0; k < 4 && !e; k++) { const c = ORDER[(this.i + k) % 4]; if (fits(c) && t - this.s[c] > 40) { e = c; this.i += k + 1; } } if (e) { this.s[e] = t + 0.4; this.cur = e; if (this.want === e) this.want = e; } }
    return this.s;
  }
  countdown(t) { return Math.max(0, this.next - t); }
}
// 大水桶：b 为事件开始后的秒数。返回倾角与水位
export const POUR = 7.75;
export function bucketState(b) {
  if (b < 0) return { a: 0, l: 0.9 }; let a = 0, l;
  if (b < 5.6) a = 0; else if (b < 7) { const q = b - 5.6; a = 0.085 * Math.sin(q * 9.2) * Math.min(1, q * 1.6); } else if (b < 8.5) { const q = (b - 7) / 1.5; a = 2.06 * q * q * (2.2 - 1.2 * q); } else if (b < 10.4) { const q = b - 8.5; a = 2.06 - 0.10 * Math.exp(-2.6 * q) * Math.sin(q * 8); } else { const q = b - 10.4; a = 2.055 * Math.exp(-1.05 * q) * Math.cos(q * 2.35) * (1 - ss(5.2, 6.6, q)); }
  const fill = Math.min(0.9, 0.9 * (b - 11.5) / 58); l = b < 3.6 ? 0.9 + 0.1 * (b / 3.6) : b < 7.4 ? 1 : b < 9.4 ? 1 - ss(7.4, 9.4, b) : Math.max(0, fill); return { a, l };
}
