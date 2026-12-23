// 环境特效进程：把飞行过程记录变成某一时刻的尘土、烟、火、火花与焦痕。
// 每一粒的状态是（过程记录，时刻）的函数，跳到任意位置都得到同样的画面。参数 {player: 进程号}。
import "std";
let P = 0; let LOG = []; let gen = 0; let wind = [3, 245]; let B = []; let n = 0; let wx = 0; let wz = 0;
fn h(a) { let s = sin(a * 12.9898 + 4.1414) * 43758.5453; return s - floor(s); }
fn puff(x, y, z, s, r, g, b, a, rot, kind, shape, k) { if (a < 0.004) { return null; } push(B, x); push(B, y); push(B, z); push(B, s); push(B, r); push(B, g); push(B, b); push(B, a); push(B, rot); push(B, kind); push(B, shape); push(B, k); }
fn ease(f) { return 1 - (1 - f) * (1 - f); }
// 下洗扬尘：贴地向外推开，随后上卷变淡
fn dust(e, i, T) {
  let age = T - e[0]; let agl = e[3] - e[9] - 1.6; if (age > 1.9 || agl > 8.5 || e[11] >= 0) { return null; } let q = e[5] * 2 * max(0, 1 - agl / 8.5); if (q < 0.12) { return null; }
  for (let j = 0; j < 3; j += 1) { let s = i * 3.7 + j * 1.31; let life = 1.1 + 0.7 * h(s + 0.3); let f = age / life; if (f >= 1) { continue; } let a = h(s) * 6.283; let r = 3.4 + 1.6 * h(s + 0.7) + (5.2 + 4 * h(s + 0.9)) * ease(f) * (0.5 + 0.5 * q); let y = 0.35 + (0.5 + 1.9 * h(s + 0.5)) * f * f * 1.6; let c = 0.86 + 0.22 * h(s + 0.2);
    puff(e[2] + cos(a) * r + wx * age * 0.35, e[9] + y, e[4] + sin(a) * r + wz * age * 0.35, 0.7 + 2.1 * ease(f), 0.62 * c, 0.52 * c, 0.38 * c, 0.34 * q * sin(3.1416 * pow(f, 0.55)), a * 3 + age * 0.7, 0, floor(h(s + 0.4) * 4), 1 - f); }
}
fn smoke(e, i, T) { // 故障后的烟与坠毁后的燃烧
  let age = T - e[0]; let sm = e[10]; if (sm <= 0.03) { return null; } let ex = e[11];
  if (ex < 0) { let life = 2.4 + 1.2 * h(i); let f = age / life; if (f < 1) { for (let j = 0; j < 2; j += 1) { let s = i * 2.9 + j * 0.77; let u = 1 + 0.6 * h(s); let d = h(s + 0.6) * 0.9; puff(e[2] + e[12] * 1.2 + e[6] * (age * 0.12 - j * 0.016) + wx * age * 0.75 + (h(s + 0.1) - 0.5) * (0.4 + age * 0.9), e[3] + 1.15 + e[7] * age * 0.1 + u * age * 0.85, e[4] + e[13] * 1.2 + e[8] * (age * 0.12 - j * 0.016) + wz * age * 0.75 + (h(s + 0.2) - 0.5) * (0.4 + age * 0.9), 0.34 + 2.3 * ease(f) * u, 0.10 + 0.13 * f + d * 0.04, 0.10 + 0.13 * f + d * 0.04, 0.11 + 0.14 * f + d * 0.04, 0.62 * sm * pow(1 - f, 1.3) * min(1, age * 9), i + age * 0.8, 0, floor(h(s + 0.4) * 4), 1 - f); } if (age < 0.16 && sm > 0.45 && h(i * 1.7) > 0.45) { puff(e[2], e[3] + 1.2, e[4], 0.42, 9, 3.6, 0.8, 0.9 * (1 - age / 0.16), i, 1, i % 4, 1 - age / 0.16); } }
    return null; }
  let k = max(0, 1 - ex / 2.1); if (k <= 0) { return null; } // 坠毁后的火与烟，约两秒内烧尽
  for (let j = 0; j < 2; j += 1) { let s = i * 4.3 + j * 0.91; let lf = 0.36 + 0.34 * h(s); let f = age / lf; if (f < 1) { let ox = (h(s + 0.1) - 0.5) * 2.6; let oz = (h(s + 0.2) - 0.5) * 1.7; puff(e[2] + ox * (1 - 0.5 * f) + wx * age * 0.4, e[3] - 0.3 + age * (3 + 2 * h(s + 0.5)), e[4] + oz * (1 - 0.5 * f) + wz * age * 0.4, (0.55 + 0.75 * h(s + 0.3)) * (0.55 + 0.6 * f) * (0.4 + 0.6 * k), 8.5 - 4 * f, 3.1 - 2.2 * f, 0.55 - 0.4 * f, 0.85 * k * (1 - f * f), s + age, 1, floor(h(s + 0.7) * 4), 1 - f); } }
  let life = 1.5 + 0.9 * h(i + 0.5); life = min(life, 3.45 - ex); let f = life > 0.05 ? age / life : 1; if (f < 1) { let u = 1 + 0.5 * h(i + 0.2); puff(e[2] + (h(i + 0.3) - 0.5) * 1.6 + wx * age * 0.8, e[3] + 0.9 + 2.5 * u * age, e[4] + (h(i + 0.4) - 0.5) * 1.3 + wz * age * 0.8, 0.7 + 2.7 * ease(f), 0.05 + 0.09 * f, 0.048 + 0.09 * f, 0.05 + 0.1 * f, 0.66 * k * pow(1 - f, 1.1) * min(1, age * 6), i * 1.3 + age * 0.6, 0, i % 4, 1 - f); }
}
fn blast(e, T) { // 撞击：火球、浓烟、贴地尘环、火花
  let age = T - e[0]; let x = e[2]; let y = e[3]; let z = e[4]; let p = min(1.3, e[5] / 16);
  if (age < 1.5) { for (let j = 0; j < 30; j += 1) { let lf = 0.55 + 0.85 * h(j + 0.1); let f = age / lf; if (f >= 1) { continue; } let a = h(j + 0.2) * 6.283; let v = h(j + 0.3); let r = (0.5 + 3.4 * v) * ease(min(1, f * 1.8)) * p; let c = 1 - f; puff(x + cos(a) * r + e[6] * age * 0.16 + wx * age * 0.3, y + 0.2 + (0.5 + 3.4 * h(j + 0.4)) * ease(f) * p + age * 1.4, z + sin(a) * r + e[8] * age * 0.16 + wz * age * 0.3, (0.8 + 1.7 * ease(min(1, f * 1.6))) * (0.7 + 0.6 * h(j + 0.5)) * p, 8.5 * c * c + 2.2, 3.3 * c * c + 0.42, 0.8 * c * c * c + 0.05, 0.92 * min(1, c * 1.7), a * 4 + age * (h(j) - 0.5) * 3, 1, j % 4, c); } }
  for (let j = 0; j < 34; j += 1) { let t0 = 0.08 + 0.22 * h(j + 0.6); let q = age - t0; let lf = 1.9 + 1.35 * h(j + 0.7); if (q <= 0 || q >= lf) { continue; } let f = q / lf; let a = h(j + 0.8) * 6.283; let r = (0.8 + 3.0 * h(j + 0.9)) * ease(min(1, f * 1.4)) * p; let d = 0.03 + 0.12 * f + 0.04 * h(j); puff(x + cos(a) * r + e[6] * 0.1 * ease(f) + wx * q * 0.85, y + 0.8 + (1.4 + 4.4 * h(j + 0.15)) * ease(f) * p + q * 0.5, z + sin(a) * r + e[8] * 0.1 * ease(f) + wz * q * 0.85, (1.1 + 2.9 * ease(f)) * (0.7 + 0.5 * h(j + 0.25)) * p, d, d * 0.98, d * 1.02, 0.85 * pow(1 - f, 1.25) * min(1, q * 8), a * 2 + q * 0.5 * (h(j + 0.35) - 0.5) * 3, 0, j % 4, 1 - f); }
  for (let j = 0; j < 36; j += 1) { let lf = 1.4 + 1.5 * h(j + 0.45); let f = age / lf; if (f >= 1) { continue; } let a = j / 36 * 6.283 + h(j) * 0.3; let r = (2.6 + 6.6 * h(j + 0.55)) * ease(min(1, f * 1.25)) * p; let c = 0.8 + 0.3 * h(j + 0.65); puff(x + cos(a) * r + wx * age * 0.4, y - 0.9 + 0.5 + 1.4 * f * h(j + 0.75) * 1.7, z + sin(a) * r + wz * age * 0.4, (0.9 + 2.2 * ease(f)) * p, 0.46 * c, 0.37 * c, 0.26 * c, 0.62 * pow(1 - f, 1.2) * min(1, age * 12), a * 5 + age * 0.4, 0, j % 4, 1 - f); }
  if (age < 1.6) { for (let j = 0; j < 90; j += 1) { let lf = 0.5 + 1.1 * h(j + 0.12); if (age > lf) { continue; } let a = h(j + 0.22) * 6.283; let v = 5 + 15 * h(j + 0.32); let el = 0.2 + 1.2 * h(j + 0.42); let vx = cos(a) * cos(el) * v + e[6] * 0.25; let vz = sin(a) * cos(el) * v + e[8] * 0.25; let vy = sin(el) * v; let yy = y + vy * age - 4.9 * age * age; if (yy < y - 1.4) { continue; } let c = 1 - age / lf; puff(x + vx * age * 0.85, yy, z + vz * age * 0.85, 0.045 + 0.03 * h(j), 26 * c, 11 * c * c, 2.4 * c * c, vz, 0, 3, vx, vy - 9.8 * age); } }
}
fn hit(e, i, T) { let age = T - e[0]; if (age > 1.3) { return null; } let m = e[5]; for (let j = 0; j < 5; j += 1) { let s = i * 7.1 + j; let f = age / (0.6 + 0.7 * h(s)); if (f >= 1) { continue; } let a = h(s + 0.1) * 6.283; let r = (0.4 + 1.8 * h(s + 0.2)) * ease(f) * m; puff(e[2] + cos(a) * r + wx * age * 0.4, e[3] + 0.2 + 0.9 * ease(f), e[4] + sin(a) * r + wz * age * 0.4, 0.4 + 1.3 * ease(f) * m, 0.44, 0.36, 0.26, 0.5 * m * (1 - f) * min(1, age * 14), a * 3, 0, j % 4, 1 - f); } if (age < 0.5) { for (let j = 0; j < 10; j += 1) { let s = i * 3.3 + j * 0.61; let a = h(s) * 6.283; let v = 2 + 7 * h(s + 0.3); let c = 1 - age / 0.5; puff(e[2] + cos(a) * v * age, e[3] + (2 + 4 * h(s + 0.5)) * age - 4.9 * age * age, e[4] + sin(a) * v * age, 0.03, 22 * c, 10 * c, 3 * c, sin(a) * v, 0, 3, cos(a) * v, 3 - 9.8 * age); } } }
fn trail(e, i, T, g) { // 飞散部件拖出的烟：沿抛物线留下
  let age = T - e[0]; if (age > 1.9) { return null; } for (let j = 0; j < 9; j += 1) { let tj = 0.03 + j * 0.055; let q = age - tj; if (q <= 0) { break; } let lf = 0.7 + 0.5 * h(i + j * 0.3); let f = q / lf; if (f >= 1) { continue; } let y = e[3] + e[7] * tj - 4.9 * tj * tj; if (y < g - 0.3) { break; } puff(e[2] + e[6] * tj + wx * q * 0.6, y + q * 0.7, e[4] + e[8] * tj + wz * q * 0.6, 0.16 + 0.75 * ease(f), 0.09 + 0.1 * f, 0.09 + 0.1 * f, 0.1 + 0.1 * f, 0.5 * (1 - f) * (1 - j / 11), i + j, 0, j % 4, 1 - f); if (j < 5 && q < 0.14) { puff(e[2] + e[6] * tj, y, e[4] + e[8] * tj, 0.2, 8, 3, 0.6, 0.8 * (1 - q / 0.14), i + j, 1, j % 4, 1 - q / 0.14); } }
}
fn draw(T) {
  B = []; let glow = [0, 0, 0, 0]; let sc = []; let ext = -1; let a = deg2(wind[1]); wx = 0 - sin(a) * wind[0]; wz = cos(a) * wind[0]; let ld = null; let lo = 0; let hi = len(LOG); let from = T - 4.2; while (lo < hi) { let m = floor((lo + hi) / 2); if (LOG[m][0] < from) { lo = m + 1; } else { hi = m; } }
  let gy = 0; let ntr = 0;
  for (let i = 0; i < len(LOG); i += 1) { let e = LOG[i]; if (e[0] > T + 0.0001) { break; } if (e[1] == 2) { let age = T - e[0]; ext = age; let g = e[3] - 1.2; push(sc, e[2]); push(sc, e[4]); push(sc, 3.4); push(sc, min(1, age * 5)); if (i >= lo) { blast(e, T); } let fl = 0.8 + 0.2 * sin(T * 37) * sin(T * 23); glow = [e[2], e[3] + 1.6, e[4], (1500 * exp(0 - age * 4.2) + (age < 2.1 ? 95 * (1 - age / 2.1) * fl : 0)) * min(1, age * 30), 1, 0.52, 0.2]; } if (i < lo) { continue; } if (e[1] == 0) { gy = e[9]; if (i % 2 == 0) { dust(e, i, T); } smoke(e, i, T); ld = e; } else if (e[1] == 1) { hit(e, i, T); } else if (e[1] == 3 && ntr < 14) { ntr += 1; trail(e, i, T, gy); } }
  if (ld != null && ext >= 0 && len(sc) < 8) { push(sc, ld[2]); push(sc, ld[4]); push(sc, 2.4); push(sc, min(0.75, ext * 0.5)); } return { b: B, glow: glow, sc: sc };
}
fn deg2(a) { return a * 0.0174533; }
fn start() {
  P = args().player;
  while (true) {
    let ms = sys("recvall", 4000); if (len(ms) == 0 && sys("pstate", P) == "gone") { exit(); } let want = null;
    for (let m of ms) { let d = m.data; if (d.t == "log" && d.gen == gen) { if (d.from <= len(LOG)) { LOG = slice(LOG, 0, d.from); for (let e of d.l) { push(LOG, e); } } } else if (d.t == "reset") { gen = d.gen; LOG = []; wind = d.wind; } else if (d.t == "cut") { gen = d.gen; LOG = slice(LOG, 0, d.n); } else if (d.t == "want" && m.from == P) { want = d; } }
    if (want != null) { if (want.wind != null) { wind = want.wind; } let r = draw(want.T); send(P, { t: "fx", n: want.n, T: want.T, b: pack(r.b), k: len(r.b) / 12, glow: r.glow, sc: r.sc }); }
  }
}
