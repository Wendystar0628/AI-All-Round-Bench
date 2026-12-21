'use strict';
/* ==================================================================
   镜头时间线：关键帧采样 + 房间切换
   全部镜头共用一条 76 秒的全局时间线；末尾回到开场机位。
   ================================================================== */
const REACTOR_POS = [0, -4200, 0];
const LOOP_T = 76;

// 旗舰坐标：x 0(尾)…1120(首)，机库 x250..600 / y50..140 / z20..135，
// 机库口朝 +Z 开在 x300..470 / z≈196；导能长廊 x600..880 / y50..116 / z±42。
const SHOTS = [
  { // 1 贴着近卫舰滑行，沿旗舰侧舷向前，逐步带出巨舰与阵列
    t0: 0, t1: 9.5, room: 'ship', fov: [46, 52],
    keys: [
      { t: 0, p: [-150, 178, 604], tg: [250, 108, 232] },
      { t: 3.5, p: [24, 162, 524], tg: [404, 100, 190] },
      { t: 7, p: [232, 164, 424], tg: [462, 98, 152] },
      { t: 9.5, p: [398, 158, 336], tg: [444, 98, 150] },
    ],
  },
  { // 2 靠近机库口，小艇从舱口飞出
    t0: 9.5, t1: 15, room: 'ship', fov: [52, 50],
    keys: [
      { t: 9.5, p: [398, 158, 336], tg: [444, 98, 150] },
      { t: 11.6, p: [400, 136, 268], tg: [418, 96, 128] },
      { t: 13.4, p: [402, 116, 228], tg: [410, 94, 110] },
      { t: 15, p: [402, 104, 192], tg: [412, 92, 92] },
    ],
  },
  { // 3 机库内部：沿停泊位与桥架下方前进
    t0: 15, t1: 24, room: 'ship', fov: [50, 56],
    keys: [
      { t: 15, p: [400, 104, 196], tg: [424, 96, 116] },
      { t: 18, p: [400, 100, 152], tg: [500, 92, 84] },
      { t: 21, p: [428, 96, 112], tg: [578, 90, 62] },
      { t: 24, p: [498, 94, 82], tg: [642, 90, 44] },
    ],
  },
  { // 4 导能长廊：在装填装置之间穿行
    t0: 24, t1: 33, room: 'ship', fov: [56, 52],
    keys: [
      { t: 24, p: [516, 92, 56], tg: [628, 88, 20] },
      { t: 26.5, p: [596, 90, 26], tg: [692, 86, 6] },
      { t: 29.5, p: [680, 88, 5], tg: [782, 86, 0] },
      { t: 33, p: [786, 86, 1], tg: [872, 88, -10] },
    ],
  },
  { // 5 侧向暗通道（遮挡转场）
    t0: 33, t1: 35.5, room: 'ship', fov: [52, 48],
    keys: [
      { t: 33, p: [790, 86, 4], tg: [872, 88, -12] },
      { t: 34.2, p: [824, 86, -26], tg: [866, 86, -66] },
      { t: 35.5, p: [846, 86, -68], tg: [880, 88, -108] },
    ],
  },
  { // 6 动力核心中庭：沿核心抬升，环带与平台层层展开
    t0: 35.5, t1: 46, room: 'reactor', fov: [60, 54],
    keys: [
      { t: 35.5, p: [-80, -66, 26], tg: [-10, -30, 6] },
      { t: 39, p: [-82, -24, 20], tg: [0, 6, 0] },
      { t: 42.5, p: [-80, 20, 26], tg: [0, 48, 0] },
      { t: 46, p: [-72, 62, 24], tg: [0, 92, 0] },
    ],
  },
  { // 7 升入顶部暗井
    t0: 46, t1: 48, room: 'reactor', fov: [54, 50],
    keys: [
      { t: 46, p: [-72, 62, 24], tg: [0, 92, 0] },
      { t: 48, p: [-52, 104, 18], tg: [0, 126, 0] },
    ],
  },
  { // 8 舰桥：从后侧进入，越过控制台群望向观景开口
    t0: 48, t1: 58, room: 'bridge', fov: [52, 58],
    keys: [
      { t: 48, p: [609, 143, -16], tg: [688, 138, 0] },
      { t: 51, p: [623, 142, -10], tg: [700, 137, 0] },
      { t: 54.2, p: [639, 141, -5], tg: [712, 136, 0] },
      { t: 56.4, p: [659, 140, -2], tg: [724, 135, 0] },
      { t: 58, p: [679, 139, 1], tg: [740, 134, 0] },
    ],
  },
  { // 9 攻击：从旗舰主炮出发，沿弹道看向陨石群
    t0: 58, t1: 69, room: 'ext', fov: [60, 52],
    keys: [
      { t: 58, p: [520, 330, 160], tg: [1200, 120, 220] },
      { t: 61, p: [720, 290, 240], tg: [1450, 95, 360] },
      { t: 64, p: [920, 230, 340], tg: [1700, 60, 560] },
      { t: 66.5, p: [1060, 190, 430], tg: [1900, 35, 700] },
      { t: 69, p: [1180, 155, 510], tg: [2050, 15, 820] },
    ],
  },
  { // 10 全队护盾：拉开，看整支编队
    t0: 69, t1: 73, room: 'ext', fov: [52, 58],
    keys: [
      { t: 69, p: [1180, 155, 510], tg: [2050, 15, 820] },
      { t: 71, p: [1060, 300, 760], tg: [920, 120, 220] },
      { t: 73, p: [820, 360, 700], tg: [700, 130, 120] },
    ],
  },
  { // 11 加速回望，接回开场机位
    t0: 73, t1: 76, room: 'ext', fov: [58, 46],
    keys: [
      { t: 73, p: [820, 360, 700], tg: [700, 130, 120] },
      { t: 74.6, p: [400, 260, 640], tg: [430, 128, 190] },
      { t: 76, p: [-150, 178, 604], tg: [250, 108, 232] },
    ],
  },
];

function catmullScalar(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}

function shotAt(t) {
  for (let i = 0; i < SHOTS.length; i++) {
    const s = SHOTS[i];
    if (t >= s.t0 && t < s.t1) return i;
  }
  return SHOTS.length - 1;
}

function sampleShot(s, t) {
  const keys = s.keys;
  let i = 0;
  while (i < keys.length - 2 && t > keys[i + 1].t) i++;
  const k0 = keys[Math.max(0, i - 1)], k1 = keys[i], k2 = keys[Math.min(keys.length - 1, i + 1)], k3 = keys[Math.min(keys.length - 1, i + 2)];
  const u = clamp((t - k1.t) / Math.max(1e-5, k2.t - k1.t), 0, 1);
  const e = u * u * (3 - 2 * u); // 平滑
  const p = [0, 0, 0], tg = [0, 0, 0];
  for (let c = 0; c < 3; c++) {
    p[c] = catmullScalar(k0.p[c], k1.p[c], k2.p[c], k3.p[c], e);
    tg[c] = catmullScalar(k0.tg[c], k1.tg[c], k2.tg[c], k3.tg[c], e);
  }
  const fov = lerp(s.fov[0], s.fov[1], clamp((t - s.t0) / (s.t1 - s.t0), 0, 1));
  return { p, tg, fov };
}

function roomAt(t) {
  const i = shotAt(t);
  return SHOTS[i].room;
}

/* 过渡：曝光压暗（穿舱 / 换层） */
function exposureAt(t) {
  let e = 1;
  for (const tt of [35.5, 48]) {
    const d = Math.abs(t - tt);
    if (d < 0.4) e = Math.min(e, smoothstep(0.4, 0.1, d) * 0.94 + 0.06);
  }
  return e;
}

function updateCamera(t) {
  if (window.__cam) { cam.set(window.__cam.p, window.__cam.tg, window.__cam.fov || 55, 0); cam.update(renderer.W / renderer.H); return; }
  const i = shotAt(t);
  const s = SHOTS[i];
  const sm = sampleShot(s, t);
  let p = sm.p, tg = sm.tg;
  if (s.room === 'reactor') { p = V3.add(p, REACTOR_POS); tg = V3.add(tg, REACTOR_POS); }
  cam.set(p, tg, sm.fov, 0);
  cam.update(renderer.W / renderer.H);
}
