import { ironImpactOffset, makeForgeStrike } from "./iron-hit.js";
import { val, clamp } from "./model.js";
export class Synth {
  constructor() {
    this.active = [];
    this.muted = false;
    this.until = 0;
  }
  async start(t) {
    if (!this.ctx) this.ctx = new AudioContext();
    await this.ctx.resume();
    if (!this.ironBuffer) this.ironBuffer = makeForgeStrike(this.ctx);
    this.seek(t);
  }
  seek(t) {
    this.stop();
    this.until = t - 0.0001;
    this.justSought = true;
  }
  stop() {
    for (let a of this.active) {
      try {
        a.stop();
      } catch {}
    }
    this.active = [];
  }
  tone(at, duration, freq, wave, gain, to) {
    if (!(gain > 0)) return;
    let ctx = this.ctx,
      o = ctx.createOscillator(),
      g = ctx.createGain();
    o.type = wave;
    o.frequency.setValueAtTime(Math.max(20, freq), at);
    if (to)
      o.frequency.exponentialRampToValueAtTime(Math.max(20, to), at + duration);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(Math.max(0.00011, gain), at + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    o.connect(g).connect(ctx.destination);
    o.start(at);
    o.stop(at + duration + 0.02);
    this.active.push(o);
    o.onended = () => {
      o.disconnect();
      g.disconnect();
      this.active = this.active.filter((a) => a !== o);
    };
  }
  ironHit(at, volume, offset, duration) {
    if (volume <= 0) return;
    const source = this.ctx.createBufferSource(),
      gain = this.ctx.createGain();
    source.buffer = this.ironBuffer;
    gain.gain.value = volume;
    source.connect(gain).connect(this.ctx.destination);
    this.active.push(source);
    source.onended = () => {
      source.disconnect();
      gain.disconnect();
      this.active = this.active.filter((node) => node !== source);
    };
    source.start(at, offset, duration);
  }
  tick(c, t) {
    if (!this.ctx || this.muted) return;
    if (t < this.until - 0.23 || t > this.until + 0.4) this.seek(t);
    let end = t + 0.11;
    for (let l of c.layers.filter((a) => a.visible && a.type === "audio")) {
      let v = (p) => val(c, l, p, t),
        beat = Math.max(0.09, v("beat")),
        vol = clamp(v("volume")),
        pitch = v("pitch"),
        play = (u, d, f, w, g, to) => {
          if (u >= l.start && u < l.end && u >= this.until && u < end)
            this.tone(
              this.ctx.currentTime + Math.max(0, u - t),
              d,
              f,
              w,
              g * vol,
              to,
            );
        };
      for (
        let k = Math.floor(this.until / beat);
        k <= Math.ceil(end / beat);
        k++
      ) {
        if (k < 0) continue;
        let u = k * beat,
          notes = [0, 7, 3, 10, 0, 5, 3, 7],
          f = pitch * 2 ** (notes[k % 8] / 12);
        play(u, 0.46, f, l.tone === "saw" ? "sawtooth" : "sine", 0.37);
        if (k % 2 === 0) play(u + 0.024, 0.35, f * 4, "triangle", 0.07);
      }
      for (let u of l.events || []) {
        if (l.tone === "forge") {
          if (u >= l.start && u < l.end) {
            const origin = u - ironImpactOffset;
            const start = Math.max(l.start, origin);
            const finish = Math.min(l.end, origin + this.ironBuffer.duration);
            const pending =
              start >= this.until || (this.justSought && t < finish);
            if (pending && start < end && t < finish) {
              const from = Math.max(t, start);
              this.ironHit(
                this.ctx.currentTime + from - t,
                clamp(val(c, l, "volume", u)) * 1.55,
                from - origin,
                finish - from,
              );
            }
          }
          continue;
        }
        for (let [a, d, g] of [
          [1, 0.38, 0.7],
          [2.38, 0.23, 0.21],
          [4.15, 0.18, 0.15],
          [7.7, 0.1, 0.12],
        ])
          play(u, d, 210 * a, "sine", g, 125 * a);
        play(u, 0.22, 95, "triangle", 0.7, 29);
      }
    }
    this.justSought = false;
    this.until = end;
  }
}
