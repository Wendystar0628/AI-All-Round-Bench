'use strict';
/* 四个固定演示（时间线、慢放、机位）与 window.videoExport 导出接口。
   时间线以“仿真时间”t 为准；慢放段 [t0, t1, 倍率] 把仿真时间映射成演示（视频）时间 T。
   机位关键帧同样按仿真时间插值，因此慢放时镜头仍然跟着物理事件走。 */
(function () {
  const G = window.G;
  const ease = (u) => { u = Math.min(1, Math.max(0, u)); return u * u * (3 - 2 * u); };
  const lerp3 = (a, b, u) => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];

  function scaleAt(slow, t) { for (const s of slow) if (t >= s[0] && t < s[1]) return s[2]; return 1; }
  function videoOfSim(slow, t) {
    let T = 0, t0 = 0;
    for (const s of slow) {
      if (t <= s[0]) return T + (t - t0);
      const e = Math.min(t, s[1]);
      T += (s[0] - t0) + (e - s[0]) / s[2]; t0 = s[1];
    }
    return T + (t - t0);
  }
  const val = (v, ctx) => (typeof v === 'function' ? v(ctx) : v);
  function cameraAt(keys, t, ctx) {
    if (!keys || !keys.length) return null;
    let k0 = keys[0];
    if (t < k0.t) return { pos: val(k0.pos, ctx), target: val(k0.target, ctx), fov: k0.fov || 30 };
    for (let i = 1; i < keys.length; i++) {
      const k1 = keys[i];
      if (t < k1.t) {
        if (k1.cut) break;
        const u = ease((t - k0.t) / Math.max(1e-6, k1.t - k0.t));
        return { pos: lerp3(val(k0.pos, ctx), val(k1.pos, ctx), u), target: lerp3(val(k0.target, ctx), val(k1.target, ctx), u), fov: (k0.fov || 30) + ((k1.fov || 30) - (k0.fov || 30)) * u };
      }
      k0 = k1;
    }
    return { pos: val(k0.pos, ctx), target: val(k0.target, ctx), fov: k0.fov || 30 };
  }

  class DemoRun {
    constructor(def, app) { this.def = def; this.app = app; this.T = 0; this.t = 0; this.next = 0; this.ended = false; }
    async setup() { await this.def.setup(this.app, this); this.applyCamera(); }
    // 推进 dT 的演示时间（内部按 maxStep 细分，跨过慢放边界时自动换挡）
    async advance(dT, maxStep) {
      const def = this.def, sc = this.app.scene;
      let remain = dT;
      while (remain > 1e-9) {
        const dv = Math.min(maxStep, remain);
        const t1 = this.t + dv * scaleAt(def.slow, this.t);
        while (this.next < def.events.length && def.events[this.next].t <= t1) { def.events[this.next].fn(this.app, this); this.next++; }
        await sc.update(dv * scaleAt(def.slow, this.t));
        this.app.afterUpdate(sc);
        this.T += dv; this.t = t1; remain -= dv;
      }
      this.applyCamera();
      if (this.T >= def.duration - 1e-6) this.ended = true;
    }
    applyCamera() {
      const c = cameraAt(this.def.camera, this.t, this);
      if (c) { G.camera.pos = c.pos; G.camera.target = c.target; G.camera.fov = c.fov; }
    }
  }

  // 跟随最新一颗球的中心（用于偏心冲击里滚落的球）
  function ballPos(app, fb) {
    const balls = app.scene.sim.balls;
    for (let i = balls.length - 1; i >= 0; i--) { const b = balls[i]; if (b && b.active !== false && b.pos) return [b.pos[0], Math.max(0.04, b.pos[1]), b.pos[2]]; }
    return fb;
  }

  const DEFS = [
    {
      id: 'jelly-center', scene: 'jelly', duration: 8, title: '正中冲击',
      slow: [[0.13, 0.42, 0.2], [0.42, 0.80, 0.5]],
      setup: async (app) => {
        const js = app.scene;
        js.reset();
        js.setParams({ E: 26000, tough: 0.9, mass: 0.6, height: 0.15, kind: 'metal', target: 0 });
        js.dropBall({ body: 0, offset: [0, 0], height: 0.15, mass: 0.6, kind: 'metal', now: true });
      },
      events: [],
      camera: [
        { t: 0, pos: [0.36, 0.34, 0.76], target: [0, 0.185, 0] },
        { t: 0.20, pos: [0.24, 0.17, 0.46], target: [0, 0.075, 0] },
        { t: 0.62, pos: [0.20, 0.14, 0.42], target: [0, 0.06, 0] },
        { t: 0.62, cut: true, pos: [-0.34, 0.075, 0.30], target: [0, 0.05, 0] },
        { t: 1.25, pos: [-0.36, 0.09, 0.33], target: [0, 0.05, 0] },
        { t: 1.25, cut: true, pos: [0.10, 0.46, 0.26], target: [0, 0.03, 0] },
        { t: 2.1, pos: [0.14, 0.50, 0.30], target: [0, 0.03, 0] },
        { t: 2.1, cut: true, pos: [0.34, 0.44, 0.98], target: [0.06, 0.05, 0.14] },
        { t: 6.6, pos: [0.30, 0.40, 0.86], target: [0.08, 0.04, 0.20] },
      ],
    },
    {
      id: 'jelly-multi', scene: 'jelly', duration: 10, title: '连续冲击',
      slow: [[0.10, 0.30, 0.22], [0.67, 0.87, 0.3], [1.26, 1.62, 0.2]],
      setup: async (app) => {
        const js = app.scene;
        js.reset();
        js.setParams({ E: 26000, tough: 0.5, mass: 0.5, height: 0.12, kind: 'metal', target: 0 });
        js.dropBall({ body: 0, offset: [-0.004, 0.005], height: 0.12, mass: 0.5, kind: 'metal', now: true });
        js.dropBall({ body: 0, offset: [0.006, -0.004], height: 0.14, mass: 0.6, kind: 'metal', delay: 0.55 });
        js.dropBall({ body: 0, offset: [-0.003, -0.004], height: 0.28, mass: 1.8, kind: 'stone', delay: 1.10 });
      },
      events: [],
      camera: [
        { t: 0, pos: [0.36, 0.34, 0.74], target: [0, 0.17, 0] },
        { t: 0.15, pos: [0.26, 0.18, 0.48], target: [0, 0.08, 0] },
        { t: 0.36, pos: [0.24, 0.16, 0.46], target: [0, 0.065, 0] },
        { t: 0.36, cut: true, pos: [-0.36, 0.08, 0.30], target: [0, 0.055, 0] },
        { t: 1.0, pos: [-0.34, 0.09, 0.34], target: [0, 0.06, 0] },
        { t: 1.0, cut: true, pos: [0.30, 0.22, 0.50], target: [0, 0.07, 0] },
        { t: 1.9, pos: [0.34, 0.24, 0.54], target: [0, 0.06, 0] },
        { t: 1.9, cut: true, pos: [0.30, 0.40, 0.90], target: [0, 0.06, 0] },
        { t: 8.0, pos: [0.24, 0.32, 0.72], target: [0, 0.05, 0] },
      ],
    },
    {
      id: 'jelly-offset', scene: 'jelly', duration: 8, title: '偏心冲击',
      slow: [[0.12, 0.40, 0.22], [0.40, 0.85, 0.5]],
      setup: async (app) => {
        const js = app.scene;
        js.reset();
        js.setParams({ E: 26000, tough: 0.8, mass: 0.7, height: 0.16, kind: 'metal', target: 0 });
        js.dropBall({ body: 0, offset: [0.022, 0.050], height: 0.16, mass: 0.7, kind: 'metal', lateral: [0.14, 0.65], now: true });
      },
      events: [],
      camera: [
        { t: 0, pos: [0.44, 0.28, 0.60], target: [0.03, 0.13, 0.02] },
        { t: 0.20, pos: [0.34, 0.18, 0.46], target: [0.03, 0.07, 0.02] },
        { t: 0.70, pos: [0.36, 0.16, 0.44], target: [0.04, 0.05, 0.02] },
        { t: 0.70, cut: true, pos: [-0.30, 0.10, 0.42], target: [0.05, 0.05, 0.03] },
        { t: 1.5, pos: [-0.28, 0.12, 0.46], target: [0.08, 0.04, 0.05] },
        { t: 1.5, cut: true, pos: [0.46, 0.34, 0.78], target: (ctx) => ballPos(ctx.app, [0.1, 0.04, 0.3]) },
        { t: 3.2, pos: [0.50, 0.36, 0.84], target: (ctx) => ballPos(ctx.app, [0.1, 0.04, 0.3]) },
        { t: 3.2, cut: true, pos: [0.30, 0.46, 1.02], target: [0.06, 0.04, 0.16] },
        { t: 6.4, pos: [0.26, 0.42, 0.92], target: [0.06, 0.04, 0.18] },
      ],
    },
    {
      id: 'tank-full', scene: 'tank', duration: 20, title: '水槽全景',
      slow: [[0.14, 0.46, 0.3], [5.6, 6.3, 0.5]],
      setup: async (app) => {
        const ts = app.scene;
        ts.reset();
        ts.setParams({ amplitude: 0.030, frequency: 1.25, densities: [250, 620, 1000, 1800, 3200] });
        ts.setWave(false);
        ts.releaseBalls(0.14);
      },
      events: [
        { t: 1.3, fn: (app) => app.scene.setWave(true) },
        { t: 4.2, fn: (app) => app.scene.setParams({ amplitude: 0.050, frequency: 1.40 }) },
        { t: 10.5, fn: (app) => app.scene.setWave(false) },
      ],
      camera: [
        { t: 0, pos: [0.55, 0.62, 1.25], target: [0.0, 0.24, 0] },
        { t: 0.5, pos: [0.34, 0.48, 0.98], target: [-0.05, 0.26, 0] },
        { t: 0.5, cut: true, pos: [-0.30, 0.40, 0.62], target: [-0.12, 0.30, 0.0], fov: 28 },
        { t: 1.2, pos: [-0.26, 0.40, 0.66], target: [-0.10, 0.29, 0], fov: 28 },
        { t: 1.2, cut: true, pos: [0.0, 0.52, 1.50], target: [0, 0.22, 0] },
        { t: 3.4, pos: [0.0, 0.50, 1.44], target: [0, 0.22, 0] },
        { t: 3.4, cut: true, pos: [0.05, 0.16, 1.18], target: [0.0, 0.17, 0] },
        { t: 5.6, pos: [0.12, 0.17, 1.14], target: [0.05, 0.17, 0] },
        { t: 5.6, cut: true, pos: [0.85, 0.80, 0.95], target: [0.12, 0.24, 0] },
        { t: 8.4, pos: [0.75, 0.74, 1.02], target: [0.10, 0.24, 0] },
        { t: 8.4, cut: true, pos: [0.0, 0.56, 1.48], target: [0, 0.22, 0] },
        { t: 18.6, pos: [0.0, 0.54, 1.46], target: [0, 0.21, 0] },
      ],
    },
  ];

  const D = {
    list: DEFS, byId: {}, DemoRun, scaleAt, videoOfSim,
    // 演示时间 → 仿真时间
    simOfVideo(slow, T) {
      let t = 0, T0 = 0;
      for (const s of slow) {
        const seg = (s[1] - s[0]) / s[2];
        if (T <= T0 + seg) return s[0] + (T - T0) * s[2];
        T0 += seg; t = s[1];
      }
      return t + (T - T0);
    },
  };
  for (const d of DEFS) D.byId[d.id] = d;
  G.Demos = D;

  // ---- 导出接口：begin → {frames}；frame(i) 渲染第 i 帧（i/fps 秒）；end()
  const present = async () => {
    await G.device.queue.onSubmittedWorkDone();
    await new Promise((r) => requestAnimationFrame(() => r()));
  };
  window.videoExport = {
    runs: DEFS.map((d) => d.id),
    async begin(runId, opts) {
      opts = opts || {};
      const fps = Math.max(1, Math.min(120, Number(opts.fps) || 30));
      return await window.App.beginExport(runId, fps, opts);
    },
    async frame(i) { await window.App.exportFrame(Math.max(0, i | 0)); },
    end() { window.App.endExport(); },
  };
  G.present = present;
})();
