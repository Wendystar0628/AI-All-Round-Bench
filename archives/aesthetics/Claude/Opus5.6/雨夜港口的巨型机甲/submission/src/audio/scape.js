// 声景：某一时刻、某个镜头位置，每个声源有多响、在左还是在右、多闷。全部是作品时刻与镜头的纯函数
import { gust, events, heli, HELIS, LEGS, QUAY_Z, QUAY_Y, SHIP, crests, bigWave, pulse, sm, getSchedule } from '../env/world.js';

const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), exp = Math.exp, sin = Math.sin;
const near = (d, ref, pw = 1) => Math.pow(ref / Math.max(ref, d), pw);
const hash = n => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
/** 缓慢而不重复的起伏，约 -1..1 */
const drift = (t, k) => (sin(t * .13 * k + k * 7.1) + sin(t * .29 * k + k * 2.3) * .7 + sin(t * .47 * k + k * 5.9) * .45) / 2.15;

// —— 机甲外形的粗略胶囊体：只用来算“离装甲多近” ——
const CAP = [[0, 30, 0, 0, 56, 0, 9.5], [-17, 50, 0, 17, 50, 0, 7], [-20, 46, 0, -18, 23, 4, 4], [20, 46, 0, 20, 28, 1, 4], [20, 28, 1, 26, 6, 8, 2], [-9, 40, 0, -12, 0, 0, 5], [9, 40, 0, 12, 0, 0, 5]];
const segD = (p, c) => { const a = [c[3] - c[0], c[4] - c[1], c[5] - c[2]], b = [p[0] - c[0], p[1] - c[1], p[2] - c[2]], k = clamp((a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (a[0] ** 2 + a[1] ** 2 + a[2] ** 2), 0, 1); return Math.hypot(b[0] - a[0] * k, b[1] - a[1] * k, b[2] - a[2] * k) - c[6]; };
const boxD = (p, x0, x1, y0, y1, z0, z1) => Math.hypot(Math.max(x0 - p[0], 0, p[0] - x1), Math.max(y0 - p[1], 0, p[1] - y1), Math.max(z0 - p[2], 0, p[2] - z1));

/** 听者：由镜头得到位置、朝向，以及各层共用的距离 */
export function listen(t, cam) {
  cam.updateMatrixWorld(); const e = cam.matrixWorld.elements, p = [e[12], e[13], e[14]], hf = Math.atan(Math.tan(cam.fov * Math.PI / 360) * cam.aspect);
  const land = sm(QUAY_Z + 5, QUAY_Z - 12, p[2]), h = Math.max(.5, p[1] - land * QUAY_Y);
  let mech = 1e3; for (const c of CAP) mech = Math.min(mech, segD(p, c)); mech = Math.max(0, mech);
  const box = Math.min(boxD(p, -485, 520, 4, 14, -400, -114), boxD(p, SHIP.x0 + 27, SHIP.x0 + 278, 10, 32, SHIP.z - 18, SHIP.z + 18));
  let dk = 1; events(t, 0, 9, (v, u) => { if (v.type === 'bolt' && !v.far) dk = Math.min(dk, 1 - .30 * sm(.02, .12, u) * exp(-Math.max(0, u - .4) / 1.3)); if (v.type === 'wave') dk = Math.min(dk, 1 - .34 * sm(-.05, .05, u) * exp(-Math.max(0, u - .5) / 1.0)); });
  return { t, p, r: [e[0], e[1], e[2]], f: [-e[8], -e[9], -e[10]], kp: .62 / Math.sin(hf), land, h, mech, box, dk, g: gust(t), high: sm(8, 75, p[1]) };
}
const dist = (E, x, y, z) => Math.hypot(x - E.p[0], y - E.p[1], z - E.p[2]);
/** 声像：画面边缘的声源约在 ±0.62，画面外继续向两侧；很近时收拢，避免突然甩边 */
const side = (E, x, y, z) => { const a = x - E.p[0], b = y - E.p[1], c = z - E.p[2], s = a * E.r[0] + b * E.r[1] + c * E.r[2], w = a * E.f[0] + b * E.f[1] + c * E.f[2]; return clamp(s / Math.max(7, Math.hypot(s, w)) * E.kp, -.86, .86); };

/** 一直在响的声源：f(E) → [增益, 声像, 滤波频率] */
export const LOOPS = [
  // 雨：远处一片沙沙；近处密集雨点；打在装甲、地面、集装箱上
  { buf: 'rainFar', f: E => [E.dk * .40 * (1 + .95 * E.g) * (1 + .09 * drift(E.t, 1)), 0, 9200 + 6500 * E.g + 1200 * drift(E.t, 1.7)] },
  { buf: 'rainMid', f: E => [E.dk * (.20 + .30 * exp(-E.h / 16) + .16 * exp(-E.mech / 12)) * (1 + .7 * E.g) * (1 + .10 * drift(E.t, 2.1)), 0, 9000] },
  { buf: 'rainMetal', f: E => [E.dk * (1.35 * exp(-E.mech / 13) + .30 * exp(-E.mech / 48)) * (1 + .5 * E.g), .55 * side(E, 0, 42, 0), 9500] },
  { buf: 'rainGround', f: E => [E.dk * E.land * 1.15 * exp(-E.h / 13) * (1 + .5 * E.g), 0, 12000] },
  { buf: 'rainBox', f: E => [E.dk * (1.35 * exp(-E.box / 15) + .24 * exp(-E.box / 70)) * (1 + .5 * E.g), .4 * side(E, E.p[0], 10, clamp(E.p[2], -400, -114)), 7000] },
  // 海：涌浪的低沉起伏、近海面的碎水声、码头前沿不断的拍岸
  { buf: 'seaLow', f: E => [E.dk * (.20 + .46 * exp(-E.h / 34)) * (1 - .62 * E.land) * (1 + .16 * drift(E.t, 3.1)), 0, 1200] },
  { buf: 'seaWash', off: 6.2, f: E => [E.dk * (.10 + .92 * exp(-E.h / 21)) * (1 - .82 * E.land), 0, 6000] },
  { buf: 'seaWash', off: 7.7, rate: .86, f: E => { const x = clamp(E.p[0], -300, 40), d = dist(E, x, 2, QUAY_Z); return [E.dk * .85 * near(d, 15, 1.05), .8 * side(E, clamp(E.p[0] * .6, -120, 40), 2, QUAY_Z), 700 + 4200 * exp(-d / 60)]; } },
  { buf: 'seaWash', off: 3.1, rate: .72, f: E => { const b = bigWave(E.t); if (b[0] < .05) return [0, 0, 900]; const d = Math.hypot(E.p[1] - 2, E.p[2] - b[1]); return [.80 * b[0] / 5 * near(d, 24, 1) * (1 - .55 * sm(-.15, .05, b[2])), side(E, E.p[0] * .5, 2, b[1]), 500 + 3200 * exp(-d / 30)]; } },
  // 风：一股宽带气流加三条会随阵风升高的啸音
  { buf: 'white', type: 'bandpass', q: .55, f: E => [E.dk * (.17 + .15 * E.high) * (1 + 1.5 * E.g) * (1 + .22 * drift(E.t, 2.6)), wind(E) * .5, 330 + 260 * E.g + 70 * drift(E.t, 3.7)] },
  { buf: 'white', off: 2.3, type: 'bandpass', q: 13, f: E => [E.dk * (.42 + .75 * E.high + 3.6 * Math.pow(E.g, 1.3)) * (1 + .5 * drift(E.t, 4.3)), wind(E), 395 + 200 * E.g + 60 * drift(E.t, 5.2)] },
  { buf: 'white', off: 4.1, type: 'bandpass', q: 17, f: E => [E.dk * (.20 + .45 * E.high + 3.0 * Math.pow(E.g, 1.5)) * (1 + .55 * drift(E.t + 9, 4.9)), wind(E) * .8, 610 + 330 * E.g + 95 * drift(E.t + 4, 6.1)] },
  { buf: 'white', off: 5.9, type: 'bandpass', q: 22, f: E => [E.dk * (.05 + 1.6 * Math.pow(E.g, 2)) * (1 + .5 * drift(E.t + 5, 6.3)), wind(E) * .6, 980 + 460 * E.g + 120 * drift(E.t + 2, 7.4)] },
  // 直升机、核动力炉
  ...Array.from({ length: HELIS }, (_, i) => ({ buf: 'heli', off: i * 1.9, rate: [1, .972, 1.021][i], f: E => { const p = heli(i, E.t).pos, d = dist(E, ...p); return [(.45 + .55 * E.dk) * 1.0 * near(d, 26, 1.12), side(E, ...p), 380 + 7000 * exp(-d / 42)]; } })),
  { buf: 'reactor', f: E => { const d = dist(E, 1.1, 46.8, 7.1), c = [(E.p[0] - 1.1) * .156 + (E.p[1] - 46.8) * .035 + (E.p[2] - 7.1) * .987, 0]; return [(.35 + .65 * E.dk) * 1.0 * near(d, 11.5, 1.45) * (.52 + .48 * sm(-.5, .7, c[0] / Math.max(1, d))) * pulse(E.t), side(E, 1.1, 46.8, 7.1), 260 + 3600 * exp(-d / 26)]; } },
];
/** 阵风从画面世界的 -x 吹向 +x，声像随之扫过；平时轻轻游移 */
function wind(E) { let k = .35 * drift(E.t, 1.3); events(E.t, 0, 12, (v, u) => { if (v.type === 'gust' && u < v.d) { const x = E.p[0] - 70 + 140 * u / v.d; k = side(E, x, E.p[1], E.p[2] + 25 * E.f[2]); } }); return k; }

/** [t0, t1) 内开始的一次性声音，逐个交给 emit({buf, t, rate, f}) */
export function oneShots(t0, t1, emit) {
  // 浪在腿边拍碎：与水花同一时刻
  LEGS.forEach((L, i) => { for (const c of crests(L[0], L[1] + L[2], t1 + .12, t1 - t0, .1)) { const t = c.t - .12, n = Math.round(c.t * 10), s = clamp((c.h - .35) * .46, 0, 1.15), q = hash(n + i * 31); if (s < .06 || t < 0) continue; emit({ buf: 'splash' + (n + i) % 4, t, rate: .84 + .30 * q, f: E => [s * 1.15 * near(dist(E, L[0], 2, L[2]), 40, 1.05) * exp(-Math.max(0, E.h - 16) / 55), side(E, L[0], 3, L[2]), 900 + 9000 * exp(-dist(E, L[0], 2, L[2]) / 110)] }); } });
  // 码头前沿：沿岸几处先后拍碎（素材里先涌上来，再拍碎，提前相应时间）
  [-150, -104, -66, -32, 2, 38].forEach((x, i) => { for (const c of crests(x, QUAY_Z + 1, t1 + .45, t1 - t0, .1)) { const n = Math.round(c.t * 10), s = clamp((c.h - .5) * .5, 0, 1.3), q = hash(n * 1.7 + i * 17), t = c.t - .45; if (s < .08 || t < 0) continue; emit({ buf: 'quay' + (n + i) % 3, t, rate: .88 + .24 * q, f: E => { const d = dist(E, x, 3, QUAY_Z); return [s * 1.05 * near(d, 34, 1.05), side(E, x, 3, QUAY_Z), 600 + 8000 * exp(-d / 95)]; } }); } });
  // 大浪与雷
  events(t1, 0, t1 - t0, (e, u) => {
    if (u >= t1 - t0 - 1e-9) return; const T = t1 - u;
    if (e.type === 'wave') emit({ buf: 'slap', t: T, rate: 1, f: E => { const d = dist(E, 0, 8, 2); return [e.a / 5.6 * 1.62 * near(d, 52, 1.1), .7 * side(E, 0, 8, 2), 900 + 15000 * exp(-d / 120)]; } });
    if (e.type === 'bolt') { const a = e.az * Math.PI / 180, far = !!e.far, k = (n = 1) => E => { const s = side(E, E.p[0] + 900 * Math.sin(a), E.p[1], E.p[2] - 900 * Math.cos(a)); return [(far ? .95 : 1.55) * e.p / (far ? .75 : 1.3) * n, (far ? .75 : .45) * s, 14000]; }; emit({ buf: far ? 'thunderFar' + (Math.round(e.t) & 1) : 'thunderNear', t: T + (far ? 2.7 : .10), rate: 1, f: k() }); if (!far) emit({ buf: 'thunderFar0', t: T + 1.7, rate: .92, f: k(.30) }); }
  });
  // 船体吱嘎、远处汽笛：时间写在日程里，没有写就按固定间隔散布
  const S = getSchedule(), cells = (list, len, j, k, fn) => { if (list) { list.forEach((t, i) => { if (t >= t0 && t < t1) fn(t, i); }); return; } for (let c = Math.max(0, Math.floor(t0 / len) - 1); c <= Math.floor(t1 / len); c++) { const t = (c + .25 + j * hash(c * 3.7 + k)) * len; if (t >= t0 && t < t1) fn(t, c); } };
  cells(S.creak, 11, .6, 5, (t, i) => { const x = SHIP.x0 + 20 + 90 * hash(i * 5.3 + 2); emit({ buf: 'creak' + (i % 3), t, rate: .82 + .3 * hash(i * 9.1), f: E => { const d = dist(E, x, 6, SHIP.z + 18); return [.60 * near(d, 38, .9), side(E, x, 6, SHIP.z + 18), 900 + 5000 * exp(-d / 90)]; } }); });
  cells(S.horn, 53, .35, 1, (t, i) => emit({ buf: 'horn', t, rate: i % 2 ? .89 : 1, f: E => [.17 * (1 + .35 * E.high) * (1 - .15 * E.land), .8 * side(E, 520, 20, -300), 900] }));
}
