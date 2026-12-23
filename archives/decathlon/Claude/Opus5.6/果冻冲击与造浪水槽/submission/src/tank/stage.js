// 水槽场景控制：小球分组、释放、造浪
import { TankSim } from './sim.js';
import { TankRender } from './render.js';
import { LX, LZ, RB, MAXB, WATER0 } from './geom.js';
import { Readback } from '../common/gpu.js';

export const GROUPS = [
  { name: '浮球', rho: 0.30, css: '#f1532a' },
  { name: '半浮球', rho: 0.68, css: '#f5bb2c' },
  { name: '中性球', rho: 1.00, css: '#c14fb0' },
  { name: '重球', rho: 2.40, css: '#3d5a86' },
];
export const NBALL = 48;
export const groupOf = (i) => [0, 3, 1, 2, 1, 0, 3, 2, 2, 1, 0, 3][i % 12];

export class TankStage {
  constructor(g, post) {
    this.g = g; this.post = post; this.sim = new TankSim(g); this.sim.init(); this.view = new TankRender(g, this.sim);
    this.rho = GROUPS.map((x) => x.rho); this.wave = { on: false, amp: 0.62, freq: 0.66 };
    this.rb = new Readback(g, [{ name: 'stats', buffer: this.sim.stats, size: 64, type: Float32Array }, { name: 'ball', buffer: this.sim.ballBuf, size: MAXB * 80, type: Float32Array }]);
    this.queue = []; this.groups = [];
  }
  async load() { await this.reset(); }
  async reset() { this.rb.clear(); this.sim.reset(); this.queue = []; this.groups = []; this.wave.on = false; this.acc = 0; this.released = 0; this.calmT = 99; this._wave(); }
  _wave() { const w = this.sim.wave; w.on = this.wave.on; w.amp = this.wave.amp; w.period = 1 / this.wave.freq; }
  setWave(o) { const was = this.wave.on; Object.assign(this.wave, o); if (was && !this.wave.on) this.calmT = 0; this._wave(); }
  setDensity(g, rho) { this.rho[g] = rho; this.sim.setDensity(g, rho, this.groups); }

  // 第 i 个小球的投放位置（错落布置，避免同时触水）
  drop(i, delay, y = 1.15, vy = 0) {
    const col = Math.floor(i / 4), row = i % 4;
    const x = 0.74 + (col % 12) * 0.176 + (row % 2) * 0.07 + 0.02 * Math.sin(i * 12.9), z = 0.135 + row * 0.25 + 0.018 * Math.sin(i * 7.7 + 1);
    this.queue.push({ t: this.sim.time + delay, i, p: [x, y, Math.min(LZ - RB - 0.01, Math.max(RB + 0.01, z))], v: [0, vy, 0], g: groupOf(i) });
    this.queue.sort((a, b) => a.t - b.t);
  }
  release() {
    // 再次释放：先收走全部小球，再依次投下
    this.sim.removeAll(); this.queue = []; this.groups = [];
    const order = Array.from({ length: NBALL }, (_, i) => (i * 29 + 11) % NBALL);
    order.forEach((i, k) => this.drop(i, 0.05 + k * 0.042 + (k > 23 ? 0.25 : 0), 1.12 + ((i * 7) % 5) * 0.05));
    this.released++;
  }
  tick(dt) {
    while (this.queue.length && this.queue[0].t <= this.sim.time + 1e-6) {
      const q = this.queue.shift(); this.groups[q.i] = q.g; const a = q.i * 2.4;
      this.sim.setBall(q.i, { p: q.p, v: q.v, rho: this.rho[q.g], group: q.g, q: [Math.sin(a) * 0.5, Math.cos(a) * 0.5, 0.5, 0.5] });
    }
    this.calmT += dt; this.sim.calm = this.wave.on ? 0 : Math.min(1, Math.max(0, (this.calmT - 0.8) / 2.5));
    this.sim.step(dt);
  }
  // 实时推进：固定步长累加
  async advance(dt) { const H = 1 / 120; this.acc += dt; let n = 0; while (this.acc >= H && n < 6) { this.tick(H); this.acc -= H; n++; } if (n === 6) this.acc = 0; }
  resize(w, h) { if (this.view.w !== w || this.view.h !== h) this.view.resize(w, h); }
  render(cam, o) { this.view.render(this.post, cam, o); }
}
export { WATER0, LX, LZ };
