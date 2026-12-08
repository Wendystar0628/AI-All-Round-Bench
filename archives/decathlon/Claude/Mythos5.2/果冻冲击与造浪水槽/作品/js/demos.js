// 四段预置演示：参数、触发时序、慢放分段与镜头
// segments: [模拟时长(秒), 播放倍率]；倍率 <1 为慢放。
import * as THREE from 'three';

export class Timeline {
  constructor(segments) {
    this.seg = [];
    let v = 0, s = 0;
    for (const [dur, rate] of segments) { this.seg.push({ s0: s, v0: v, dur, rate, vdur: dur / rate }); v += dur / rate; s += dur; }
    this.duration = v; this.simDuration = s;
  }
  simAt(vt) {
    for (const g of this.seg) if (vt <= g.v0 + g.vdur) return g.s0 + Math.max(0, vt - g.v0) * g.rate;
    return this.simDuration;
  }
  rateAt(vt) { for (const g of this.seg) if (vt <= g.v0 + g.vdur) return g.rate; return 1; }
}

const V = (a) => new THREE.Vector3(a[0], a[1], a[2]);
const ease = (t) => t * t * (3 - 2 * t);

// 关键帧镜头（按视频时间），target 可以是函数（跟拍）
export function keyCam(keys) {
  return (vt, simT, sc) => {
    let i = 0;
    while (i < keys.length - 1 && vt > keys[i + 1].t) i++;
    const a = keys[i], b = keys[Math.min(i + 1, keys.length - 1)];
    const k = a === b ? 0 : ease(Math.min(1, Math.max(0, (vt - a.t) / (b.t - a.t))));
    const res = (q) => (typeof q === 'function' ? V(q(sc, simT)) : V(q));
    const pos = res(a.pos).lerp(res(b.pos), k);
    const tgt = res(a.target).lerp(res(b.target), k);
    const fov = a.fov + ((b.fov ?? a.fov) - a.fov) * k;
    return { pos, target: tgt, fov };
  };
}

function ballPos(sc, idx, fallback) {
  const b = sc.world.balls[idx];
  return b ? b.x : fallback;
}

export const DEMOS = {
  'jelly-center': {
    scene: 'jelly', title: '正中单击',
    segments: [[0.1, 1], [0.95, 0.24], [2.7, 1]],
    setup(sc) {
      sc.params.softness = 1.0; sc.params.toughness = 1.0;
      sc.reset();
      sc.applyMaterial();
      const [cx, top, cz] = sc.jellyCenter(1);
      sc.spawnBall({ pos: [cx, top + 0.2, cz], vel: [0, -3.0, 0], mass: 6.0, kind: 'steel' });
    },
    camera: keyCam([
      { t: 0, pos: [0.55, 0.42, 0.95], target: [0, 0.14, 0], fov: 34 },
      { t: 1.0, pos: [0.42, 0.25, 0.7], target: [0, 0.1, 0], fov: 33 },
      { t: 4.2, pos: [0.36, 0.2, 0.62], target: [0, 0.12, 0], fov: 33 },
      { t: 6.5, pos: [0.5, 0.36, 0.85], target: [0, 0.12, 0], fov: 34 },
    ]),
  },
  'jelly-multi': {
    scene: 'jelly', title: '连击',
    segments: [[1.1, 1], [0.9, 0.25], [3.1, 1]],
    setup(sc) {
      sc.params.softness = 1.0; sc.params.toughness = 1.0;
      sc.reset();
      sc.applyMaterial();
      const [cx, top, cz] = sc.jellyCenter(0);
      const W = sc.world;
      sc.spawnBall({ pos: [cx + 0.01, top + 0.08, cz], vel: [0, -2.0, 0], mass: 0.9, kind: 'stone' });
      sc.pending.push({ t: 0.52, fn: () => sc.spawnBall({ pos: [cx - 0.015, top + 0.32, cz + 0.01], vel: [0, -1.9, 0], mass: 1.9, kind: 'steel' }) });
      sc.pending.push({ t: 1.08, fn: () => sc.spawnBall({ pos: [cx + 0.005, top + 0.35, cz - 0.005], vel: [0, -4.6, 0], mass: 9.0, kind: 'steel' }) });
      void W;
    },
    camera: keyCam([
      { t: 0, pos: [-0.12, 0.42, 0.78], target: [-0.5, 0.12, 0.08], fov: 36 },
      { t: 1.3, pos: [-0.18, 0.34, 0.66], target: [-0.52, 0.1, 0.08], fov: 34 },
      { t: 4.4, pos: [-0.2, 0.36, 0.62], target: [-0.52, 0.08, 0.08], fov: 34 },
      { t: 7.6, pos: [-0.05, 0.55, 0.85], target: [-0.5, 0.06, 0.08], fov: 36 },
    ]),
  },
  'jelly-offset': {
    scene: 'jelly', title: '偏击',
    segments: [[0.1, 1], [0.8, 0.3], [4.6, 1]],
    setup(sc) {
      sc.params.softness = 1.0; sc.params.toughness = 1.0;
      sc.reset();
      sc.applyMaterial();
      const [cx, top, cz] = sc.jellyCenter(2);
      // 斜向砸在高冻的右上沿
      sc.spawnBall({ pos: [cx + 0.2, top + 0.12, cz + 0.02], vel: [-2.1, -2.6, 0.0], mass: 3.2, kind: 'steel' });
      // 台面上静置一颗石球，等滚落的钢球来撞
      sc.spawnBall({ pos: [0.66, 0.06, 0.36], vel: [0, 0, 0], mass: 1.6, kind: 'stone' });
    },
    camera: keyCam([
      { t: 0, pos: [0.95, 0.5, 0.95], target: [0.45, 0.15, -0.02], fov: 36 },
      { t: 1.2, pos: [0.88, 0.42, 0.9], target: [0.45, 0.13, 0.0], fov: 36 },
      { t: 3.0, pos: [0.85, 0.48, 1.12], target: [0.5, 0.08, 0.12], fov: 40 },
      { t: 7.0, pos: [0.7, 0.62, 1.3], target: [0.4, 0.06, 0.12], fov: 42 },
    ]),
  },
  'tank-full': {
    scene: 'tank', title: '风浪',
    segments: [[0.15, 1], [0.9, 0.35], [5.8, 1], [0.9, 0.4], [0.15, 1], [0.65, 0.4], [7.35, 1]],
    setup(sc) { sc.setupFullDemo(); },
    camera: null, // 由水槽场景提供
  },
};

for (const k of Object.keys(DEMOS)) {
  const d = DEMOS[k];
  d.id = k;
  d.timeline = new Timeline(d.segments);
  d.duration = d.timeline.duration;
}
