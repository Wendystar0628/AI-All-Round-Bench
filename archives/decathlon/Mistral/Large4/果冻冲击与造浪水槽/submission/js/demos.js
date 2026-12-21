// ============================================================================
// 四段预置演示：主题、触发时序、慢放窗口与镜头走位
// ============================================================================
import { smoothstep, lerp } from './common.js';

function cam(t0, t1, pos, target, cut = false) {
  return { t0, t1, pos, target, cut };
}

export const DEMOS = [
  {
    id: 'jelly-center', scene: 'jelly', duration: 7.6,
    setup(ctx) {
      const s = ctx.stage;
      s.reset();
      s.setSoft(0.42); s.setTough(0.85); s.setMass(0.55); s.setHeight(0.5);
    },
    events: [
      { t: 0.15, fn(ctx) { ctx.stage.impactCenter(); } }
    ],
    slow: [{ t0: 0.55, t1: 2.5, scale: 0.3 }],
    camera: [
      cam(0, 0.9, [2.7, 1.7, 3.3], [-0.4, 0.4, 0]),
      cam(0.9, 2.6, [1.8, 1.15, 2.3], [-0.62, 0.32, 0.05]),
      cam(2.6, 7.6, [2.3, 1.5, 2.9], [-0.5, 0.35, 0.1])
    ]
  },
  {
    id: 'jelly-multi', scene: 'jelly', duration: 9.6,
    setup(ctx) {
      const s = ctx.stage;
      s.reset();
      s.setSoft(0.5); s.setTough(0.3); s.setMass(0.8); s.setHeight(0.6);
    },
    events: [
      { t: 0.15, fn(ctx) { const j = ctx.stage.jellies[0]; ctx.stage._spawnBall({ x: j.opts.cx - 0.07, y: ctx.stage.dropHeight(j), z: j.opts.cz, r: 0.12, m: ctx.stage.ballMass() * 0.55 }); } },
      { t: 1.7, fn(ctx) { const j = ctx.stage.jellies[0]; ctx.stage._spawnBall({ x: j.opts.cx + 0.09, y: ctx.stage.dropHeight(j) * 1.05, z: j.opts.cz - 0.06, r: 0.14, m: ctx.stage.ballMass() * 0.9 }); } },
      { t: 3.6, fn(ctx) { const j = ctx.stage.jellies[0]; ctx.stage._spawnBall({ x: j.opts.cx, y: ctx.stage.dropHeight(j) * 1.1, z: j.opts.cz + 0.05, r: 0.17, m: ctx.stage.ballMass() * 1.7 }); } }
    ],
    slow: [{ t0: 3.9, t1: 6.4, scale: 0.3 }],
    camera: [
      cam(0, 1.2, [3.0, 1.9, 3.5], [-0.2, 0.35, 0]),
      cam(1.2, 3.8, [1.9, 1.2, 2.5], [-0.62, 0.3, 0.05]),
      cam(3.8, 9.6, [1.35, 0.95, 1.8], [-0.62, 0.28, 0.05])
    ]
  },
  {
    id: 'jelly-offset', scene: 'jelly', duration: 7.6,
    setup(ctx) {
      const s = ctx.stage;
      s.reset();
      s.setSoft(0.5); s.setTough(0.85); s.setMass(0.5); s.setHeight(0.65);
      // 台上预置一颗小球，等偏击的球滚过去撞
      ctx.stage._spawnBall({ x: 1.05, y: 0.11, z: 0.32, r: 0.11, m: 8 });
    },
    events: [
      { t: 0.15, fn(ctx) { ctx.stage.impactOffset(); } }
    ],
    slow: [{ t0: 0.6, t1: 2.3, scale: 0.32 }],
    camera: [
      cam(0, 0.8, [2.9, 1.8, 3.2], [0.2, 0.3, 0]),
      cam(0.8, 3.2, [2.1, 1.25, 2.5], [0.45, 0.25, -0.1]),
      cam(3.2, 7.6, [2.5, 1.5, 3.0], [0.6, 0.25, 0.25])
    ]
  },
  {
    id: 'tank-full', scene: 'tank', duration: 19.0,
    setup(ctx) {
      const t = ctx.tank;
      t.reset();
      t.setDensity(0, 500); t.setDensity(1, 850); t.setDensity(2, 1150); t.setDensity(3, 1600);
      t.setWaveAmp(0.25); t.setWaveFreq((1.0 - 0.4) / 1.8); t.setWaveOn(false);
    },
    events: [
      { t: 0.2, fn(ctx) { ctx.tank.dropBalls(); } },
      { t: 4.6, fn(ctx) { ctx.tank.setWaveOn(true); ctx.tank.setWaveAmp(0.22); } },
      { t: 7.0, fn(ctx) { ctx.tank.setWaveAmp(0.5); } },
      { t: 9.6, fn(ctx) { ctx.tank.setWaveAmp(0.8); ctx.tank.setWaveFreq((1.25 - 0.4) / 1.8); } },
      { t: 12.2, fn(ctx) { ctx.tank.setWaveAmp(1.0); ctx.tank.setWaveFreq((1.55 - 0.4) / 1.8); } },
      { t: 15.8, fn(ctx) { ctx.tank.setWaveOn(false); } }
    ],
    slow: [{ t0: 10.6, t1: 13.0, scale: 0.4 }],
    camera: [
      cam(0, 4.5, [0.1, 1.25, 3.6], [0, 0.42, 0]),
      cam(4.5, 8.0, [-0.5, 1.0, 2.9], [-0.35, 0.5, 0]),
      cam(8.0, 11.0, [0.7, 0.95, 2.5], [0.55, 0.42, 0]),
      cam(11.0, 15.8, [0.2, 1.1, 3.1], [0.2, 0.45, 0]),
      cam(15.8, 19.0, [-0.2, 1.3, 3.7], [0, 0.45, 0])
    ]
  }
];

export function timeScaleAt(demo, t) {
  let s = 1;
  for (const w of demo.slow || []) if (t >= w.t0 && t <= w.t1) s *= w.scale;
  return s;
}

export function cameraAt(demo, t, out) {
  const cams = demo.camera;
  let seg = cams[0];
  for (const c of cams) { if (t >= c.t0) seg = c; }
  // 找前一段用于插值
  let prev = cams[0];
  for (const c of cams) { if (c.t1 <= t && c.t1 > prev.t1) prev = c; }
  if (seg.cut && t >= seg.t0) {
    out.pos.set(...seg.pos); out.target.set(...seg.target); return;
  }
  const span = Math.max(1e-6, seg.t1 - seg.t0);
  const k = smoothstep(Math.min(1, Math.max(0, (t - seg.t0) / span)));
  for (let i = 0; i < 3; i++) {
    out.pos[i] = lerp(prev.pos[i], seg.pos[i], k);
    out.target[i] = lerp(prev.target[i], seg.target[i], k);
  }
}
