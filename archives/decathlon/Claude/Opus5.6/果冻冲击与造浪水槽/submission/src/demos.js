// 四段内置演示：布置、触发时序、慢放曲线与镜头全部预置。
// 演示以自身的主时钟推进（水槽 1/120 s，果冻按子步取整），与取样帧率、真实时间无关。
import { Warp, CameraTrack } from './timeline.js';
import { DTJ } from './jelly/sim.js';

const CENTER = {
  id: 'jelly-center', title: '正中单击', note: '包球 · 压扁 · 弹起 · 余振', scene: 'jelly', duration: 7.6,
  layout: [
    { shape: 'tower', x: -0.43, z: -0.20, rot: 0.35, mu: 8200, strength: 9e4, color: 'lime' },
    { shape: 'pudding', x: 0.0, z: 0.0, rot: 0.13, mu: 5200, strength: 9e4, color: 'raspberry' },
    { shape: 'block', x: 0.46, z: -0.22, rot: -0.35, mu: 12000, strength: 9e4, color: 'amber' },
  ],
  balls: [{ t: 0, i: 0, p: [0.0, 0.78, 0.0], v: [0, -1.6, 0], r: 0.058, m: 4.6, mat: 0 }],
  speed: [[0, 0.95], [0.16, 0.8], [0.30, 0.11], [1.75, 0.11], [2.5, 0.30], [3.6, 0.55], [4.4, 0.9], [7.6, 1.0]],
  camera: [
    { t: 0, eye: [0.30, 0.52, 1.28], at: [0.0, 0.26, 0.0], fov: 30 },
    { t: 0.32, eye: [0.24, 0.42, 1.08], at: [0.0, 0.165, 0.0], fov: 27 },
    { t: 1.6, eye: [0.08, 0.36, 0.98], at: [0.0, 0.12, 0.0], fov: 26 },
    { t: 2.9, eye: [-0.10, 0.36, 1.06], at: [0.0, 0.17, 0.0], fov: 28 },
    { t: 5.0, eye: [-0.16, 0.42, 1.16], at: [0.0, 0.14, 0.0], fov: 28 },
    { t: 7.6, eye: [-0.06, 0.45, 1.24], at: [0.0, 0.125, 0.0], fov: 28 },
  ],
};

const MULTI = {
  id: 'jelly-multi', title: '连击', note: '一记重过一记 · 开裂', scene: 'jelly', duration: 9.8,
  layout: [
    { shape: 'pudding', x: -0.46, z: -0.24, rot: 0.2, mu: 5200, strength: 9e4, color: 'raspberry' },
    { shape: 'block', x: 0.0, z: 0.0, rot: 0.32, mu: 6600, strength: 43000, color: 'amber' },
    { shape: 'tower', x: 0.45, z: -0.24, rot: 0.35, mu: 8200, strength: 9e4, color: 'lime' },
  ],
  balls: [
    { t: 0.0, i: 0, p: [-0.030, 0.42, 0.012], v: [-0.36, -1.5, 0.14], r: 0.040, m: 1.3, mat: 1 },
    { t: 0.30, i: 1, p: [0.02, 0.60, 0.0], v: [0.42, -1.6, 0.12], r: 0.046, m: 2.2, mat: 0 },
    { t: 0.66, i: 2, p: [0.0, 0.72, 0.0], v: [-0.30, -1.5, 0.30], r: 0.052, m: 3.2, mat: 0 },
    { t: 1.10, i: 3, p: [0.0, 1.15, 0.0], v: [0, -7.4, 0], r: 0.062, m: 13.5, mat: 0 },
  ],
  speed: [[0, 0.9], [0.18, 0.46], [2.40, 0.46], [2.58, 0.08], [4.7, 0.08], [6.0, 0.24], [7.2, 0.6], [9.8, 1.0]],
  camera: [
    { t: 0, eye: [-0.34, 0.46, 1.16], at: [0.0, 0.20, 0.0], fov: 29 },
    { t: 2.6, eye: [0.02, 0.44, 1.12], at: [0.0, 0.17, 0.0], fov: 28 },
    { t: 3.5, eye: [0.12, 0.44, 0.98], at: [0.0, 0.13, 0.0], fov: 27 },
    { t: 5.6, eye: [0.34, 0.42, 0.88], at: [0.0, 0.08, 0.0], fov: 28 },
    { t: 7.6, eye: [0.30, 0.50, 1.02], at: [0.0, 0.07, 0.0], fov: 30 },
    { t: 9.8, eye: [0.20, 0.54, 1.10], at: [0.0, 0.07, 0.0], fov: 30 },
  ],
};

const OFFSET = {
  id: 'jelly-offset', title: '偏击', note: '倾斜 · 滑移 · 滚落相碰', scene: 'jelly', duration: 7.8,
  layout: [
    { shape: 'tower', x: -0.10, z: 0.0, rot: 0.25, mu: 7600, strength: 9e4, color: 'lime' },
    { shape: 'block', x: 0.42, z: -0.03, rot: 0.42, mu: 11000, strength: 9e4, color: 'amber' },
    { shape: 'pudding', x: -0.56, z: -0.26, rot: 0.1, mu: 5200, strength: 9e4, color: 'raspberry' },
  ],
  balls: [
    { t: 0, i: 0, p: [-0.62, 0.52, 0.03], v: [2.3, -0.2, -0.05], r: 0.054, m: 3.4, mat: 0 },
    { t: 0, i: 1, p: [0.155, 0.042, 0.125], r: 0.042, m: 0.84, mat: 1 },
    { t: 0, i: 2, p: [0.26, 0.036, 0.22], r: 0.036, m: 0.53, mat: 1 },
  ],
  speed: [[0, 0.95], [0.15, 0.6], [0.32, 0.13], [1.7, 0.13], [2.5, 0.4], [3.6, 0.6], [4.6, 0.95], [7.8, 1.0]],
  camera: [
    { t: 0, eye: [-0.10, 0.44, 1.42], at: [-0.10, 0.22, 0.0], fov: 30 },
    { t: 0.4, eye: [0.0, 0.40, 1.20], at: [-0.06, 0.18, 0.0], fov: 29 },
    { t: 2.0, eye: [0.10, 0.40, 1.16], at: [0.02, 0.14, 0.0], fov: 29 },
    { t: 3.6, eye: [0.26, 0.46, 1.22], at: [0.12, 0.10, 0.02], fov: 30 },
    { t: 7.8, eye: [0.22, 0.52, 1.34], at: [0.12, 0.10, 0.02], fov: 30 },
  ],
};

const TANK = {
  id: 'tank-full', title: '风浪', note: '入水 · 分层 · 破浪 · 平息', scene: 'tank', duration: 19.6,
  drops(stage) {
    // 第一颗重球领头，随后各组成批入水
    const q = (i, t, y, vy) => stage.drop(i, t, y, vy);
    q(13, 0.0, 0.90, -2.2); q(18, 0.16, 1.05, -1.2); q(16, 0.26, 1.02, -1.0);
    const rest = Array.from({ length: 48 }, (_, i) => (i * 29 + 11) % 48).filter((i) => ![13, 18, 16].includes(i));
    rest.forEach((i, k) => q(i, 0.44 + k * 0.026, 1.05 + ((i * 7) % 5) * 0.05, -1.4));
  },
  wave: [[0, 0], [3.3, 0.30], [5.2, 0.58], [7.0, 0.95], [14.2, 0]],      // 演示时刻 → 幅度（0 为停机）
  freq: 0.68,
  speed: [[0, 0.8], [0.10, 0.34], [1.3, 0.34], [2.0, 0.9], [3.2, 1.15], [7.9, 1.12], [8.5, 0.45], [9.0, 0.45], [9.35, 0.8], [9.7, 0.40], [11.2, 0.40], [11.7, 0.85], [12.2, 0.8], [14.0, 0.9], [14.6, 1.3], [19.6, 1.5]],
  camera: [
    // 第一颗重球入水：贴近水面看空腔、水冠与水柱
    { t: 0, eye: [-0.62, 0.70, 1.55], at: [-0.76, 0.58, -0.10], fov: 29 },
    { t: 1.5, eye: [-0.52, 0.66, 1.62], at: [-0.70, 0.50, -0.10], fov: 30 },
    // 球群落下、按密度分层
    { t: 2.6, eye: [-0.22, 0.74, 2.45], at: [-0.42, 0.50, 0.0], fov: 30 },
    { t: 4.0, eye: [0.02, 0.72, 3.05], at: [-0.30, 0.44, 0.0], fov: 30 },
    { t: 5.8, eye: [0.20, 0.80, 3.35], at: [0.02, 0.48, 0.0], fov: 31 },
    // 跟着第一道大浪推到礁石
    { t: 7.6, eye: [0.10, 0.78, 2.70], at: [-0.10, 0.54, 0.0], fov: 30 },
    { t: 8.9, eye: [0.62, 0.78, 2.30], at: [0.62, 0.60, 0.0], fov: 30 },
    { t: 9.55, eye: [0.98, 0.84, 2.55], at: [1.12, 0.58, 0.0], fov: 31 },
    // 切到浪峰：翻卷
    { t: 9.6, cut: 1, eye: [0.10, 0.68, 1.95], at: [-0.72, 0.60, 0.0], fov: 33 },
    { t: 11.0, eye: [0.45, 0.70, 2.05], at: [0.02, 0.60, 0.0], fov: 33 },
    { t: 12.1, eye: [0.74, 0.82, 2.60], at: [0.66, 0.56, 0.0], fov: 32 },
    // 切到槽底：重球随底流滚动，中性球往复
    { t: 12.15, cut: 1, eye: [-0.52, 0.36, 1.62], at: [-0.84, 0.30, 0.0], fov: 31 },
    { t: 14.2, eye: [-0.30, 0.40, 1.80], at: [-0.70, 0.33, 0.0], fov: 32 },
    // 停机，全景，再缓缓推近平下来的水面
    { t: 14.25, cut: 1, eye: [0.34, 0.94, 4.10], at: [0.16, 0.48, 0.0], fov: 31 },
    { t: 19.6, eye: [0.46, 0.74, 3.15], at: [0.38, 0.45, 0.0], fov: 31 },
  ],
};

export const DEMOS = [CENTER, MULTI, OFFSET, TANK];
export const DEMO_IDS = DEMOS.map((d) => d.id);

export class DemoPlayer {
  constructor(g, stages) { this.g = g; this.stages = stages; }

  async begin(id) {
    const d = DEMOS.find((x) => x.id === id); if (!d) throw new Error('未知演示：' + id);
    this.d = d; this.stage = this.stages[d.scene]; this.warp = new Warp(d.speed, d.duration); this.track = new CameraTrack(d.camera); this.t = 0; this.tick = 0; this.delta = 0;
    const s = this.stage;
    if (d.scene === 'jelly') { await s.load(d.layout); for (const b of d.balls) s.sim.schedule(b.t, b); s.sim.advanceTo(1); }
    else { await s.reset(); s.wave.freq = d.freq; s.rho0 = [...s.rho]; s.rho = [0.30, 0.68, 1.0, 2.4]; d.drops(s); this._tankTick(); }
    await this.g.queue.onSubmittedWorkDone();
  }
  // 水槽主时钟：第 k 拍对应演示时刻 k/120
  _tankTick() {
    const s = this.stage, a = this.warp.at(this.tick / 120), b = this.warp.at((this.tick + 1) / 120), t = this.tick / 120, w = this.d.wave;
    let amp = 0; for (let i = 0; i < w.length; i++) if (t >= w[i][0]) amp = w[i][1];
    if (amp !== s.wave.amp || (amp > 0) !== s.wave.on) { if (amp > 0) s.setWave({ on: true, amp }); else if (s.wave.on) s.setWave({ on: false }); }
    const dt = b - a, n = Math.ceil(dt * 118 - 1e-6); for (let i = 0; i < n; i++) s.tick(dt / n);
    this.tick++;
  }
  // 推进到演示时刻 t（秒）
  async advance(t) {
    const { d, stage: s } = this; t = Math.min(t, d.duration);
    if (d.scene === 'jelly') {
      const goal = Math.max(1, Math.round(this.warp.at(t) / DTJ));
      while (s.sim.sub < goal) { s.sim.advanceTo(Math.min(goal, s.sim.sub + 500)); if (s.sim.sub < goal) await this.g.queue.onSubmittedWorkDone(); }
      s.simT = s.sim.time;
    } else {
      // 模拟状态总在 [t, t+1拍) 内；向回外推不足一拍的余量
      let n = 0; while (this.tick / 120 < t - 1e-9) { this._tankTick(); if (++n % 10 === 0) await this.g.queue.onSubmittedWorkDone(); }
      this.delta = this.warp.at(t) - this.warp.at(this.tick / 120);
    }
    this.t = t;
  }
  speed() { return this.warp.speed(this.t); }
  camera() { return this.track.at(this.t); }
  render(o) { this.stage.render(this.camera(), { ...o, delta: this.d.scene === 'tank' ? this.delta : 0 }); }
}
