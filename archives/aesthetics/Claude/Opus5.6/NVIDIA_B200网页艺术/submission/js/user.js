// 观众的操作：每一项都是弹簧，随时可以打断、改向；各章的选择分别留存，走开再回来仍在。
import { CHAPTERS, START as A } from './copy.js';
import { Spring, clamp, sm, env } from './core/track.js';

export class User {
  constructor() { this.reset(); }
  reset() {
    this.yaw_ = new Spring(0, { k: 60, c: 13 }); this.pitch_ = new Spring(0, { k: 60, c: 13 }); this.seams = CHAPTERS.map(() => new Spring(0, { k: 150, c: 22 })); this.lift_ = new Spring(0, { k: 110, c: 17 }); this.trays = Array.from({ length: 27 }, () => new Spring(0, { k: 46, c: 11 })); this.gap_ = new Spring(0, { k: 170, c: 11 });
    this.flip = new Float32Array(20480); this.flipTo = new Uint8Array(20480); this.flipDirty = true; // 光标翻过的单元
    this.sm = new Float32Array(160); // 光标点亮过的街区
    this.px = 0; this.py = 0; this.pointer = { x: 0, y: 0, on: 0, down: false }; this.vYaw = 0; this.ch = 0; this.dirty = false;
  }
  get yaw() { return this.yaw_.v; } get pitch() { return this.pitch_.v; }
  chapterAt(S) { let i = 0; for (; i < CHAPTERS.length - 1 && S >= CHAPTERS[i].end; i++); return i; }
  /** 各章的缝偏移：以屏宽为单位，章与章之间平滑交接 */
  seamOffset(S) { let v = 0; CHAPTERS.forEach((c, i) => { const s = this.seams[i].v; if (s) v += s * (i ? sm(S, c.start - .1, c.start + .15) : 1) * (i < 8 ? 1 - sm(S, c.end - .2, c.end) : 1); }); return v; }
  liftOffset(S) { return this.lift_.v * env(S, A.xin + .6, A.pou, A.pou + 1.4, A.pou + 1.75); }
  gapOffset(S) { return this.gap_.v * env(S, A.feng + .1, A.feng + .35, A.feng + 1.35, A.feng + 1.7); }
  dragSeam(px) { const s = this.seams[this.ch]; s.t = clamp(s.t + px / innerWidth * 2, -1.1, 1.1); this.dirty = true; }
  resetSeam() { this.seams[this.ch].t = 0; }
  dragLift(px) { this.lift_.t = clamp(this.lift_.t + px / innerHeight * 2.4, -1, 1); }
  resetLift() { this.lift_.t = 0; }
  rotate(dx, dy) { this.yaw_.t -= dx / innerWidth * 210; this.pitch_.t = clamp(this.pitch_.t + dy / innerHeight * 90, -46, 40); }
  step(dt, S) { this.ch = this.chapterAt(S); this.yaw_.step(dt); this.pitch_.step(dt); for (const s of this.seams) s.step(dt); this.lift_.step(dt); this.gap_.step(dt); for (const s of this.trays) s.step(dt); }
}
