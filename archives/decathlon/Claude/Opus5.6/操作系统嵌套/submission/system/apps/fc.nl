// 飞控程序：读带时间戳的传感器，写总距与舵面，让 24 号直升机保持飞行。可以在编辑器里修改，保存后在播放器里点“重启飞控”。
// 接口（参数 {plant: 飞行场景的进程号}）：
//   sys("sensor", 进程号) → { t 采样时刻(毫秒), now 现在, x y z 位置, vf vr vy 前/右/上速度, lf lr 前倾/右倾(正弦值), lfr lrr 倾斜角速度, yr 右转角速度,
//                            hdg 航向(度，北 0 东 90), agl 离地高度, rpm 旋翼转速(0~1), u 当前控制量, cmd 任务 {mode, heading}, pads 停机坪, params 机体参数 }
//   sys("control", 进程号, [总距 0~1, 纵向 -1~1 前推为正, 横向 -1~1 右压为正, 踏板 -1~1 右转为正])，保持到下一次写入
// 机体不稳定：倾斜会以约 0.16 秒的时间常数自行放大，所以每个周期都要预测这段时间里的发展。本程序逐个试算候选操纵量，
// 每周期约三百万条指令；预算变少时周期随之变长，预测跟不上发散，机体就会抖动以至失控。
import "std";
let plant = 0; let G = 9.81; let N = 16; let H = 0.022;     // 预测步数与步长（秒）
let K2 = 21; let KU = 28; let iy = 0; let hold = null; let last = -1; let dtc = 0.03; let phase = ""; let ty = 0;

// 试算一个轴：先用 u1 再用 u2，返回偏离目标的代价。a 倾斜，w 角速度
fn rollout(a, w, ref, u1, u2) {
  let c = 0; let h2 = H / 4;
  for (let i = 0; i < N; i += 1) {
    let u = i < 5 ? u1 : u2;
    for (let j = 0; j < 4; j += 1) { w += (K2 * a + KU * u - 1.15 * w) * h2; a += w * h2; }
    let e = a - ref; c += e * e * 6 + w * w * 0.09 + u * u * 0.012; if (a > 0.9 || a < -0.9) { c += 30; }
  }
  let e = a - ref; return c + e * e * 60 + w * w * 1.6;
}
// 网格搜索，逐级收窄
fn search(a, w, ref, u0) {
  let b1 = u0; let b2 = 0; let span = 1; let best = 1e18;
  for (let level = 0; level < 5; level += 1) { let c1 = b1; let c2 = b2;
    for (let i = -5; i <= 5; i += 1) { let u1 = max(-1, min(1, c1 + span * i / 5));
      for (let k = -5; k <= 5; k += 1) { let u2 = max(-1, min(1, c2 + span * k / 5)); let c = rollout(a, w, ref, u1, u2); if (c < best) { best = c; b1 = u1; b2 = u2; } } }
    span = span * 0.32; }
  return b1;
}
fn lim(v, a) { return max(-a, min(a, v)); }
fn wrap180(a) { return (a % 360 + 540) % 360 - 180; }

fn cycle() {
  let s = sys("sensor", plant); if (s == null || s.t == last) { sleep(1); return null; } last = s.t; if (s.broken) { sys("control", plant, [0, 0, 0, 0]); sleep(200); return null; }
  K2 = s.params.unstable * s.params.unstable; KU = s.params.pitch; let cmd = s.cmd; if (hold == null || hold.mode != cmd.mode) { hold = { mode: cmd.mode, x: s.x + s.vx * 1.2, z: s.z + s.vz * 1.2 }; phase = ""; }
  let fx = sin(s.hdg * 0.0174533); let fz = 0 - cos(s.hdg * 0.0174533); let hd = cmd.heading; let vfr = 0; let vrr = 0; let alt = 9;   // 目标：前向速度、右向速度、高度
  if (cmd.mode == "fly") { vfr = abs(wrap180(hd - s.hdg)) < 40 ? 11 : 4; alt = 11; }
  else {
    if (cmd.mode == "land1" || cmd.mode == "land2") { let p = s.pads[cmd.mode == "land2" ? 1 : 0]; hold.x = p.x; hold.z = p.z; let d = hypot2(p.x - s.x, p.z - s.z); if (d > 6) { hd = (atan2(p.x - s.x, 0 - (p.z - s.z)) * 57.29578 + 360) % 360; } else { hd = s.hdg; } if (d < 1.6 && abs(s.vf) + abs(s.vr) < 1.4) { phase = "down"; } if (d > 3.5) { phase = ""; } alt = d > 25 ? 11 : 5.5; if (phase == "down") { alt = -1; } }
    let ex = hold.x - s.x; let ez = hold.z - s.z; let sp = hypot2(ex, ez); let v = min(9, sp * 0.42); if (sp > 0.05) { let gx = ex / sp * v; let gz = ez / sp * v; vfr = gx * fx + gz * fz; vrr = gx * (0 - fz) + gz * fx; }
  }
  // 总距：高度环。降落时按离地高度减速
  let vyr = phase == "down" ? 0 - max(0.45, min(1.6, s.agl * 0.5)) : lim((alt - s.agl) * 0.8, 2.6); iy = lim(iy + (vyr - s.vy) * 0.02, 0.12); let col = 0.5 * (1 + (vyr - s.vy) * 0.22) / max(0.6, s.up) / max(0.5, s.rpm * s.rpm) + iy; if (s.rpm < 0.75) { col = 0.05; iy = 0; } if (phase == "down" && s.agl < 0.12) { col = 0.1; iy = 0; if (s.agl < 0.05 && abs(s.vy) < 0.3) { col = 0; } }
  // 把测量外推到控制生效的时刻，再找操纵量
  let lag = lim((s.now - s.t) / 1000 + dtc, 0.08); let a1 = s.lf + s.lfr * lag; let a2 = s.lr + s.lrr * lag; let w1 = s.lfr + (K2 * s.lf + KU * s.u[1]) * lag; let w2 = s.lrr + (K2 * s.lr + KU * s.u[2]) * lag;
  let rf = lim((vfr - s.vf) * 0.055, 0.24); let rr = lim((vrr - s.vr) * 0.055, 0.2); if (s.agl < 0.25) { rf = 0; rr = 0; }
  let lon = search(a1, w1, rf, s.u[1]); let lat = search(a2, w2, rr, s.u[2]);
  let ped = lim(wrap180(hd - s.hdg) * 0.03, 0.9) - s.yr * 0.5; sys("control", plant, [col, lon, lat, lim(ped, 1)]);
  let t = time(); if (ty > 0) { dtc += (min(0.2, (t - ty) / 1000) - dtc) * 0.1; } ty = t;
}
fn hypot2(a, b) { return sqrt(a * a + b * b); }
fn start() { plant = args().plant; while (true) { cycle(); if (sys("pstate", plant) == "gone") { exit(); } } }
