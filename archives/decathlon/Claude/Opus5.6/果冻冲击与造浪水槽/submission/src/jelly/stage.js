// 果冻场景控制：布置、三种冲击、参数
import { JellySim, DTJ, MAXJB } from './sim.js';
import { JellyRender } from './render.js';
import { SHAPES } from './mesh.js';
import { Readback } from '../common/gpu.js';

export const G0 = 9.81;
// 自由模式的默认布置：三块软硬、结实程度、形状都不同的果冻
export const FREE_LAYOUT = [
  { shape: 'tower', x: -0.40, z: -0.05, rot: 0.30, mu: 7800, strength: 30000, color: 'lime' },
  { shape: 'pudding', x: 0.0, z: 0.03, rot: 0.13, mu: 4600, strength: 26000, color: 'raspberry' },
  { shape: 'block', x: 0.43, z: -0.05, rot: -0.28, mu: 11500, strength: 21000, color: 'amber' },
];
export const NAMES = Object.fromEntries(Object.entries(SHAPES).map(([k, v]) => [k, v.name]));

export class JellyStage {
  constructor(g, post, assets) {
    this.g = g; this.post = post; this.sim = new JellySim(g, assets); this.sim.init(); this.view = new JellyRender(g, this.sim);
    this.rb = new Readback(g, [{ name: 'stat', buffer: this.sim.stat, size: 256, type: Int32Array }, { name: 'ball', buffer: this.sim.ball, size: MAXJB * 96, type: Float32Array }, { name: 'cnt', buffer: this.sim.cnt, size: 16, type: Uint32Array }]);
    this.target = 1; this.ball = { mass: 4.5, radius: 0.058, height: 0.55, mat: 0 };
    this.next = 0; this.simT = 0; this.last = 'center';
  }
  async load(layout) { this.layout = layout.map((l) => ({ ...l })); this.sim.setup(this.layout); this.view.setMaterials(this.layout, 0, 0); await this.reset(); }
  async reset() { this.rb.clear(); await this.sim.reset(); this.next = 0; this.simT = 0; this.seq = []; }
  setMaterial(i, mu, strength) { this.layout[i].mu = mu; this.layout[i].strength = strength; this.sim.setBody(i, { mu, strength }); }

  _spawn(b, delay = 0) { const i = this.next; this.next = (this.next + 1) % MAXJB; this.sim.schedule(this.sim.sub * DTJ + delay, { i, ...b }); }
  // 正中 / 偏心 / 连续
  fire(kind) {
    const L = this.layout[this.target], top = SHAPES[L.shape].top, { mass, radius: r, height, mat } = this.ball;
    this.last = kind; const base = { r, m: mass, mat };
    const y = top + r + height;
    if (kind === 'center') this._spawn({ ...base, p: [L.x, y, L.z] });
    else if (kind === 'offset') {
      // 斜向撞在上半部边缘：水平速度与落下速度相当
      const w = { pudding: 0.11, block: 0.13, tower: 0.075, dome: 0.10 }[L.shape], dir = L.x > 0.2 ? 1 : -1;
      const vy = Math.sqrt(2 * G0 * height), vx = -dir * 0.55 * vy, t = 0.12, yh = top * 0.93 + r * 0.55;
      this._spawn({ ...base, p: [L.x + dir * (w + r * 0.35) - vx * t, yh + vy * t - 0.5 * G0 * t * t, L.z + 0.012], v: [vx, -(vy - G0 * t), 0], w: [0, 0, 0] });
    } else {
      const off = [[0.012, 0.0], [-0.022, 0.012], [0.016, -0.018], [0, 0.01]];
      for (let k = 0; k < 4; k++) this._spawn({ ...base, m: mass * (0.7 + 0.2 * k), p: [L.x + off[k][0], y + 0.05 * k, L.z + off[k][1]] }, k * 0.36);
    }
  }
  async advance(dt) { this.simT += dt; this.sim.advanceTo(Math.round(this.simT / DTJ)); }
  resize(w, h) { if (this.view.w !== w || this.view.h !== h) this.view.resize(w, h); }
  render(cam, o) { this.view.render(this.post, cam, o); }
}
