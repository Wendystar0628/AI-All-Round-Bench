// 环境事件时间线：同一时刻最多一件较明显的事
import { clamp, smooth, envelope } from '../core/util.js';
import { WIND } from '../config.js';
import { VOYAGE_DUR } from './voyage.js';

// 日常观看：按周期循环
const LIVE_PERIOD = 204;
const LIVE = [
  { type: 'gust', t0: 9, dur: 4.5 },
  { type: 'cloud', t0: 25 },
  { type: 'lull', t0: 47, dur: 27 },
  { type: 'cat', t0: 50, dur: 25 },
  { type: 'voyage', t0: 82 },
  { type: 'gust', t0: 146, dur: 4.2 },
  { type: 'cloud', t0: 159 },
  { type: 'dark', t0: 184, dur: 8.5 },
];

// 导出镜头组的固定编排
export const TOUR_EVENTS = [
  { type: 'cloud', t0: 6.4 },
  { type: 'gust', t0: 26.4, dur: 4.6 },
  { type: 'dark', t0: 52.8, dur: 6.8 },
  { type: 'voyage', t0: 56.6 },
  { type: 'lull', t0: 59.6, dur: 14.0 },
];

const CLOUD_SPEED = 7.5;
const CLOUD_WIDTH = 17;
const GUST_SPEED = 9.5;

export class Timeline {
  constructor(mode = 'live') {
    this.mode = mode;
  }

  events(t) {
    if (this.mode === 'tour') return TOUR_EVENTS;
    const k = Math.floor(t / LIVE_PERIOD);
    const out = [];
    for (let c = k - 1; c <= k; c++) {
      if (c < 0) continue;
      LIVE.forEach((e, i) => out.push({ ...e, t0: e.t0 + c * LIVE_PERIOD, id: c * 20 + i }));
    }
    return out;
  }

  sample(t) {
    const ev = this.events(t);
    const env = {
      t,
      voyages: [],
      gust: { t0: -100, speed: GUST_SPEED, dur: 4, strength: 0 },
      cloud: { front: -200, back: -220, soft: 2.6, strength: 0 },
      rain: 0.72 + 0.17 * Math.sin(t * 0.131) + 0.1 * Math.sin(t * 0.29 + 1.3),
      rainbow: 0,
      dark: 0,
      lighthouse: 0,
      beamAngle: 0,
      cats: [],
    };
    for (const e of ev) {
      const u = t - e.t0;
      if (e.type === 'gust') {
        if (u > -0.5 && u < e.dur + 14) env.gust = { t0: e.t0, speed: GUST_SPEED, dur: e.dur, strength: 1 };
      } else if (e.type === 'cloud') {
        const front = -29 + CLOUD_SPEED * u;
        if (u > 0 && front - CLOUD_WIDTH < 34) env.cloud = { front, back: front - CLOUD_WIDTH, soft: 2.6, strength: 0.86 };
      } else if (e.type === 'lull') {
        const k = envelope(t, e.t0, e.dur, 3.5, 4.5);
        env.rain = env.rain * (1 - k) + 0.24 * k;
        env.rainbow = Math.max(env.rainbow, envelope(t, e.t0 + 1.6, e.dur - 2.0, 3.0, 3.5));
      } else if (e.type === 'voyage') {
        if (u >= 0 && u < VOYAGE_DUR + 60) env.voyages.push(e.t0);
      } else if (e.type === 'dark') {
        const k = envelope(t, e.t0, e.dur, 2.4, 2.8);
        env.dark = Math.max(env.dark, k * 0.56);
        const on = smooth(e.t0 + 2.0, e.t0 + 2.35, t) * (1 - smooth(e.t0 + e.dur - 1.8, e.t0 + e.dur - 1.3, t));
        env.lighthouse = Math.max(env.lighthouse, on);
        env.beamAngle = (u - 2.0) * 1.55 - 2.2;
      } else if (e.type === 'cat') {
        env.cats.push({ t0: e.t0, dur: e.dur, seed: (e.id ?? 0) + 3 });
      }
    }
    env.rain = clamp(env.rain, 0.18, 1);
    env.gustAt = (x, z, tt = t) => {
      const g = env.gust;
      const s = x * WIND[0] + z * WIND[1] + 26;
      const tau = tt - g.t0 - s / g.speed;
      return g.strength * smooth(0, 1.0, tau) * (1 - smooth(g.dur, g.dur + 2.4, tau));
    };
    env.sunAt = (x, z) => {
      const c = env.cloud;
      const s = x * WIND[0] + z * WIND[1];
      return 1 - c.strength * smooth(-c.soft, c.soft, s - c.back) * (1 - smooth(-c.soft, c.soft, s - c.front));
    };
    return env;
  }
}
