'use strict';
// ---------------------------------------------------------------------------
// 四段预置演示：初态、触发时序（模拟时间）、慢放曲线（视频时间→模拟时间）、镜头
// ---------------------------------------------------------------------------
const CamTools = {
  // 关键帧镜头 keys: [{t, eye:[..], target:[..], fov}]
  keyed(keys, t) {
    const k = keys.map((q) => ({ t: q.t, v: [...q.eye, ...q.target, q.fov], ease: q.ease }));
    const v = U.sampleKeys(k, t);
    return { eye: v.slice(0, 3), target: v.slice(3, 6), fov: v[6] };
  },
  // 把镜头整体平移，使目标点向 p 靠拢（权重 w）
  follow(cam, p, w) {
    const d = U.scale(U.sub(p, cam.target), w);
    return { eye: U.add(cam.eye, d), target: U.add(cam.target, d), fov: cam.fov };
  },
  // 分镜：shots=[{t0, keys}]，按时间选镜头（镜头之间硬切），镜头内关键帧平滑插值
  shots(list, t) {
    let k = 0;
    for (let i = 0; i < list.length; i++) if (t >= list[i].t0) k = i;
    return this.keyed(list[k].keys, t);
  },
  // 轻微手持感（确定性，按视频时间）
  sway(cam, t, a) {
    const s = [Math.sin(t * 0.7) * a, Math.sin(t * 0.53 + 1) * a * 0.6, Math.cos(t * 0.61) * a];
    return { eye: U.add(cam.eye, s), target: cam.target, fov: cam.fov };
  },
};

function demoBall(S, o) {
  const J = S.sim.jellies[o.jelly];
  S.sim.updateBounds();
  const c = J.center, top = J.aabb[4];
  const M = BALL_MATS[o.mat || 'steel'];
  const r = o.r || 0.16;
  const m = o.m || Math.round(M.density * 4 / 3 * Math.PI * r * r * r);
  const pos = o.pos ? o.pos.slice() : [c[0] + (o.off ? o.off[0] : 0), top + r + (o.h || 0.5), c[2] + (o.off ? o.off[1] : 0)];
  return S.sim.addBall({ pos, vel: o.v || [0, 0, 0], r, m, mat: M.mat, e: M.e, q: U.qnorm([0.3, 0.8, 0.1, 1]) });
}

const Demos = {
  list: ['jelly-center', 'jelly-multi', 'jelly-offset', 'tank-full'],
  defs: {
    // ---------------- 正中单击 ----------------
    'jelly-center': {
      title: '正中单击', scene: 'jelly', duration: 7.6,
      rate: [{ t0: 0, rate: 1 }, { t0: 0.2, rate: 0.22, blend: 0.18 }, { t0: 2.4, rate: 1, blend: 0.6 }],
      setup(S) {
        S.jellyOverrides = {};
        S.reset([
          { type: 'strawberry', pos: [0, 0, 0], over: { tough: 3.0, mu: 12000, damp: 0.012 } },
          { type: 'mango', pos: [-1.65, 0, -0.75] },
          { type: 'lime', pos: [1.55, 0, -0.7], rotY: 0.2 },
        ]);
        this.ball = demoBall(S, { jelly: 0, h: 0.6, v: [0, -3.0, 0], r: 0.16, mat: 'steel' });
      },
      camera(t, S) {
        const cam = CamTools.keyed([
          { t: 0, eye: [1.55, 1.25, 2.55], target: [0, 0.55, 0], fov: 0.62 },
          { t: 0.5, eye: [1.25, 0.92, 2.1], target: [0, 0.38, 0], fov: 0.58 },
          { t: 2.2, eye: [1.05, 0.7, 1.85], target: [0, 0.3, 0], fov: 0.56 },
          { t: 3.6, eye: [1.45, 1.05, 2.45], target: [0, 0.42, 0], fov: 0.6 },
          { t: 7.6, eye: [1.75, 1.15, 2.75], target: [0, 0.35, 0], fov: 0.6 },
        ], t);
        const b = this.ball;
        if (b) {
          const w = 0.55 * U.smooth(0.9, 1.5, t) * (1 - U.smooth(3.2, 4.4, t));
          return CamTools.follow(cam, [cam.target[0], Math.max(b.x[1] - 0.15, 0.3), cam.target[2]], w);
        }
        return cam;
      },
    },
    // ---------------- 连击 ----------------
    'jelly-multi': {
      title: '连击', scene: 'jelly', duration: 9.9,
      rate: [
        { t0: 0, rate: 1 },
        { t0: 2.5, rate: 0.3, blend: 0.12 },
        { t0: 4.5, rate: 1, blend: 0.5 },
      ],
      setup(S) {
        S.jellyOverrides = {};
        S.reset([
          { type: 'strawberry', pos: [0, 0, 0], over: { tough: 1.02, mu: 11000, damp: 0.006 } },
          { type: 'mango', pos: [-1.7, 0, -0.7] },
          { type: 'lime', pos: [1.6, 0, -0.65], rotY: 0.2 },
        ]);
        // 一记比一记重：花岗岩 → 黄铜 → 钢 → 铸铁，后一球赶在前一次振荡平息前落下
        const hits = [
          { t: 0.0, r: 0.12, mat: 'granite', off: [0.05, 0.02], v: -3.0 },
          { t: 0.9, r: 0.14, mat: 'brass', off: [-0.06, 0.05], v: -3.8 },
          { t: 1.75, r: 0.16, mat: 'steel', off: [0.04, -0.06], v: -4.2 },
          { t: 2.6, r: 0.19, mat: 'iron', off: [0.0, 0.02], v: -6.8 },
        ];
        this.balls = [];
        for (const h of hits) {
          S.addSchedule(h.t, () => { this.balls.push(demoBall(S, { jelly: 0, h: 0.45, v: [0, h.v, 0], r: h.r, mat: h.mat, off: h.off })); });
        }
      },
      camera(t, S) {
        return CamTools.keyed([
          { t: 0, eye: [1.4, 1.02, 2.25], target: [0, 0.42, 0], fov: 0.62 },
          { t: 2.4, eye: [1.15, 0.92, 1.92], target: [0, 0.38, 0], fov: 0.6 },
          { t: 3.1, eye: [0.98, 0.84, 1.66], target: [0, 0.32, 0], fov: 0.6 },
          { t: 4.6, eye: [1.05, 0.98, 1.8], target: [0, 0.3, 0], fov: 0.62 },
          { t: 9.9, eye: [1.55, 1.4, 2.45], target: [0, 0.24, 0.05], fov: 0.66 },
        ], t);
      },
    },
    // ---------------- 偏击 ----------------
    'jelly-offset': {
      title: '偏击', scene: 'jelly', duration: 7.8,
      rate: [{ t0: 0, rate: 1 }, { t0: 0.3, rate: 0.3, blend: 0.15 }, { t0: 1.8, rate: 1, blend: 0.4 }],
      setup(S) {
        S.jellyOverrides = {};
        S.reset([
          { type: 'lime', pos: [0.35, 0, 0], rotY: 0.2, over: { tough: 3.5, mu: 8000, friction: 0.32 } },
          { type: 'strawberry', pos: [-1.35, 0, 0.25], over: { tough: 3.0 } },
          { type: 'mango', pos: [2.1, 0, 0.45] },
        ]);
        // 台上静置的花岗岩球（在钢球滚落后的路径上）
        S.sim.addBall({ pos: [1.3, 0.13, 0.24], r: 0.13, m: 25, mat: 1, e: 0.4 });
        const J = S.sim.jellies[0];
        S.sim.updateBounds();
        const top = J.aabb[4];
        this.ball = S.sim.addBall({ pos: [J.center[0] + 0.62, top + 0.2, J.center[2] + 0.05], vel: [-3.4, -2.2, -0.15], r: 0.16, m: 130, mat: 0, e: 0.5, q: [0, 0, 0, 1] });
      },
      camera(t, S) {
        const cam = CamTools.keyed([
          { t: 0, eye: [1.2, 1.2, 2.55], target: [0.3, 0.55, 0], fov: 0.62 },
          { t: 1.6, eye: [0.95, 1.0, 2.3], target: [0.2, 0.42, 0], fov: 0.62 },
          { t: 3.4, eye: [1.35, 1.2, 2.75], target: [0.7, 0.3, 0.12], fov: 0.68 },
          { t: 7.8, eye: [1.2, 1.55, 3.25], target: [0.45, 0.25, 0.08], fov: 0.74 },
        ], t);
        const b = this.ball;
        if (b && b.active) {
          const w = 0.32 * U.smooth(1.4, 2.4, t) * (1 - U.smooth(4.0, 6.0, t));
          return CamTools.follow(cam, [b.x[0], Math.max(b.x[1], 0.2), b.x[2]], w);
        }
        return cam;
      },
    },
    // ---------------- 风浪 ----------------
    'tank-full': {
      title: '风浪', scene: 'tank', duration: 19.8,
      rate: [
        { t0: 0, rate: 1 },
        { t0: 0.3, rate: 0.4, blend: 0.25 },
        { t0: 2.3, rate: 1, blend: 0.5 },
        { t0: 10.9, rate: 0.45, blend: 0.4 },
        { t0: 13.9, rate: 1, blend: 0.5 },
      ],
      setup(S) {
        S.reset();
        S.groups.forEach((g, i) => S.setGroupDensity(i, BALL_GROUPS[i].dens));
        S.amp = 28; S.freq = 0.64;
        S.releaseBalls(1.0, 0.18);
        S.addSchedule(1.6, () => { S.amp = 28; S.toggleWave(true); });
        S.addSchedule(3.4, () => { S.amp = 60; });
        S.addSchedule(4.6, () => { S.amp = 100; });
        S.addSchedule(9.8, () => { S.toggleWave(false); });
      },
      camera(t, S) {
        return CamTools.shots([
          // 入水：前上方中景，慢放看水冠、空腔与气泡；按密度分化
          { t0: 0, keys: [
            { t: 0, eye: [0.55, 1.3, 2.45], target: [0.05, 0.42, 0], fov: 0.78 },
            { t: 3.0, eye: [0.3, 1.02, 2.05], target: [0.0, 0.38, 0], fov: 0.76 },
          ] },
          // 隔着前玻璃的低机位侧视：水面 / 水中 / 槽底三层，推板推出平缓长波
          { t0: 3.0, keys: [
            { t: 3.0, eye: [-0.8, 0.5, 2.6], target: [-0.65, 0.42, 0], fov: 0.74 },
            { t: 6.0, eye: [-0.45, 0.52, 2.75], target: [-0.3, 0.42, 0], fov: 0.76 },
          ] },
          // 浪从推板处长出，越来越高
          { t0: 6.0, keys: [
            { t: 6.0, eye: [-1.05, 0.78, 2.35], target: [-1.15, 0.5, 0], fov: 0.8 },
            { t: 8.5, eye: [-0.55, 0.8, 2.35], target: [-0.6, 0.5, 0], fov: 0.8 },
          ] },
          // 跟着浪列向浅滩推进：越过暗礁、变陡
          { t0: 8.5, keys: [
            { t: 8.5, eye: [-0.2, 0.7, 2.6], target: [0.1, 0.5, 0], fov: 0.8 },
            { t: 10.9, eye: [0.45, 0.72, 2.5], target: [0.75, 0.5, 0], fov: 0.8 },
          ] },
          // 慢放：浅滩上浪顶破碎成白水、冲上远端槽壁拍击回落
          { t0: 10.9, keys: [
            { t: 10.9, eye: [0.5, 0.74, 2.25], target: [0.75, 0.5, -0.05], fov: 0.8 },
            { t: 13.9, eye: [0.8, 0.8, 2.15], target: [1.0, 0.5, -0.05], fov: 0.8 },
          ] },
          // 停机：拉开全景，白水消散、各球回到各自高度
          { t0: 13.9, keys: [
            { t: 13.9, eye: [1.45, 1.1, 2.5], target: [0.4, 0.38, 0], fov: 0.8 },
            { t: 19.8, eye: [1.75, 1.42, 2.95], target: [0.1, 0.32, 0], fov: 0.8 },
          ] },
        ], t);
      },
    },
  },
};
