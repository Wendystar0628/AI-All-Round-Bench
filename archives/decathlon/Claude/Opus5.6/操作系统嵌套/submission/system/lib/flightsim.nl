// 飞行物理：不稳定的直升机刚体、旋翼、接触与损坏、脱落部件。固定步长 1/120 秒，只由初态、控制时序与输入事件决定。
// 坐标：x 向东，y 向上，-z 向北；机体系 x 向前，y 向上，z 向右。单位为米、秒，质量取 1。
let HZ = 120; let DT = 1 / 120; let GR = 9.81;
let TN = 2; let TC = 1; let TH = 1; let TG = [];           // 地形网格：边数、格宽、半宽、高度
let OBS = []; let TREES = []; let PADS = []; let near = []; let neart = [];
let PRM = {}; let PART = []; let PTS = []; let NP = 0; let BL = []; let HUB = [0, 1.9, 0]; let RR = 5; let CHK = [];
let LOG = []; let logk = -1;                                // 供环境特效使用的过程记录
let nx = 0; let ny = 1; let nz = 0; let pen = 0;            // 最近一次接触查询的结果
let a00 = 1; let a01 = 0; let a02 = 0; let a10 = 0; let a11 = 1; let a12 = 0; let a20 = 0; let a21 = 0; let a22 = 1; // 旋转矩阵

fn h01(n) { let s = sin(n * 12.9898 + 4.1414) * 43758.5453; return s - floor(s); }
// ---------- 地形
fn noise_grid(seed) { let g = []; let s = seed * 7919 + 13; for (let i = 0; i < 1024; i += 1) { s = (s * 1103515 + 12345) % 2147483647; push(g, (s % 10007) / 10007 * 2 - 1); } return g; }
fn vnoise(g, x, z) { let i = floor(x); let j = floor(z); let u = x - i; let v = z - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); i = (i % 32 + 32) % 32; j = (j % 32 + 32) % 32; let i1 = (i + 1) % 32; let j1 = (j + 1) % 32; let a = g[j * 32 + i]; let b = g[j * 32 + i1]; let c = g[j1 * 32 + i]; let d = g[j1 * 32 + i1]; return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; }
fn terrain_build(t) { // {size, n, base, noise:[[幅度, 尺度, 种子]], hills:[[x, z, 半径x, 半径z, 高]], flats:[[x, z, 半径, 过渡, 高]]} 或直接给出 heights
  TN = t.n; TH = t.size / 2; TC = t.size / (TN - 1); if (t.heights != null) { TG = t.heights; return TG; }
  let ng = []; for (let q of t.noise) { push(ng, noise_grid(q[2])); } let out = []; let nn = len(ng); let hills = t.hills == null ? [] : t.hills; let flats = t.flats == null ? [] : t.flats;
  for (let j = 0; j < TN; j += 1) { let z = j * TC - TH; for (let i = 0; i < TN; i += 1) { let x = i * TC - TH; let h = t.base; for (let k = 0; k < nn; k += 1) { let q = t.noise[k]; h += q[0] * vnoise(ng[k], x / q[1], z / q[1]); }
      for (let q of hills) { let dx = (x - q[0]) / q[2]; let dz = (z - q[1]) / q[3]; let r = dx * dx + dz * dz; if (r < 9) { h += q[4] * exp(-r); } }
      for (let q of flats) { let dx = x - q[0]; let dz = z - q[1]; let r = sqrt(dx * dx + dz * dz); if (r < q[2] + q[3]) { let f = r <= q[2] ? 0 : (r - q[2]) / q[3]; f = f * f * (3 - 2 * f); h = q[4] + (h - q[4]) * f; } }
      push(out, round(h * 1000) / 1000); } }
  TG = out; return out;
}
fn hgt(x, z) {
  let gx = (x + TH) / TC; let gz = (z + TH) / TC; let m = TN - 1.001; if (gx < 0) { gx = 0; } if (gz < 0) { gz = 0; } if (gx > m) { gx = m; } if (gz > m) { gz = m; }
  let i = floor(gx); let j = floor(gz); let u = gx - i; let v = gz - j; let k = j * TN + i; let b = TG[k + 1]; let c = TG[k + TN]; if (u + v < 1) { let a = TG[k]; return a + (b - a) * u + (c - a) * v; } let d = TG[k + TN + 1]; return d + (c - d) * (1 - u) + (b - d) * (1 - v);
}
fn nrm(x, z) { let e = TC * 0.5; let hx = (hgt(x + e, z) - hgt(x - e, z)) / TC; let hz = (hgt(x, z + e) - hgt(x, z - e)) / TC; let l = 1 / sqrt(hx * hx + hz * hz + 1); nx = -hx * l; ny = l; nz = -hz * l; }
// ---------- 世界与机体数据
fn world_load(sc) {
  let f = sc.flight; terrain_build(sc.terrain); PRM = f.params; OBS = []; TREES = []; PADS = []; near = []; neart = []; LOG = []; logk = -1;
  for (let o of sc.obstacles == null ? [] : sc.obstacles) { let c = cos(o.yaw == null ? 0 : o.yaw * 0.0174533); let s = sin(o.yaw == null ? 0 : o.yaw * 0.0174533); let y = o.y == null ? hgt(o.x, o.z) : o.y; push(OBS, [o.x, y, o.z, o.sx / 2, o.sy, o.sz / 2, c, s, o.name == null ? "障碍" : o.name]); }
  for (let q of sc.trees == null ? [] : sc.trees) { push(TREES, [q[0], hgt(q[0], q[1]), q[1], q[2], q[3]]); }
  for (let q of sc.pads == null ? [] : sc.pads) { push(PADS, [q.x, hgt(q.x, q.z), q.z, q.r]); }
  PART = f.parts; PTS = []; for (let i = 0; i < len(PART); i += 1) { let p = PART[i]; for (let q of p.pts == null ? [] : p.pts) { push(PTS, q[0]); push(PTS, q[1]); push(PTS, q[2]); push(PTS, i); push(PTS, p.limit); } } NP = len(PTS) / 5; BL = f.rotor.blades; HUB = f.rotor.center; RR = f.rotor.r; CHK = f.chunks == null ? [] : f.chunks;
}
fn part_no(n) { for (let i = 0; i < len(PART); i += 1) { if (PART[i].node == n) { return i; } } return -1; }
fn init_state(f) { // f.start = [x, z, 航向度]，机体放在地面上
  let s = f.start; let y = hgt(s[0], s[1]) + PRM.stand; let a = (90 - s[2]) * 0.0174533 / 2; let dm = []; let at = []; for (let p of PART) { push(dm, 0); push(at, 1); }
  return { k: 0, b: [s[0], y, s[1], 0, 0, 0, 0, sin(a), 0, cos(a), 0, 0, 0], om: f.om == null ? 0 : f.om, ra: 0.6, ta: 0, eng: 1, tail: 1, bl: [1, 1, 1, 1], nb: 4, dm: dm, at: at, det: [], ex: -1, smoke: 0, u: [0, 0, 0, 0], w: [s[3] == null ? 3 : s[3], s[4] == null ? 250 : s[4]], flt: 0, fk: 0, ci: 0, ei: 0, hit: 0, rest: 0 };
}
fn clone(s) { return copy(s); }
fn rot_of(b) { let x = b[6]; let y = b[7]; let z = b[8]; let w = b[9]; a00 = 1 - 2 * (y * y + z * z); a01 = 2 * (x * y - w * z); a02 = 2 * (x * z + w * y); a10 = 2 * (x * y + w * z); a11 = 1 - 2 * (x * x + z * z); a12 = 2 * (y * z - w * x); a20 = 2 * (x * z - w * y); a21 = 2 * (y * z + w * x); a22 = 1 - 2 * (x * x + y * y); }
fn spin_q(b) { let h = DT * 0.5; let wx = b[10] * h; let wy = b[11] * h; let wz = b[12] * h; let x = b[6]; let y = b[7]; let z = b[8]; let w = b[9]; let nw = w - wx * x - wy * y - wz * z; let qx = x + wx * w + wy * z - wz * y; let qy = y + wy * w + wz * x - wx * z; let qz = z + wz * w + wx * y - wy * x; let l = 1 / sqrt(nw * nw + qx * qx + qy * qy + qz * qz); b[6] = qx * l; b[7] = qy * l; b[8] = qz * l; b[9] = nw * l; }
// 点是否碰到地形或障碍。命中时 nx,ny,nz 为法线，pen 为深度，返回 1 地形 2 障碍
fn touch(x, y, z) {
  let h = hgt(x, z); if (y < h) { nrm(x, z); pen = (h - y) * ny; return 1; }
  for (let o of near) { let ry = y - o[1]; if (ry < 0 || ry > o[4]) { continue; } let dx = x - o[0]; let dz = z - o[2]; let lx = dx * o[6] - dz * o[7]; let lz = dx * o[7] + dz * o[6]; let px = o[3] - abs(lx); let pz = o[5] - abs(lz); if (px <= 0 || pz <= 0) { continue; } let py = o[4] - ry;
    if (py < px && py < pz) { nx = 0; ny = 1; nz = 0; pen = py; } else if (px < pz) { let s = lx > 0 ? 1 : -1; nx = s * o[6]; ny = 0; nz = -s * o[7]; pen = px; } else { let s = lz > 0 ? 1 : -1; nx = s * o[7]; ny = 0; nz = s * o[6]; pen = pz; } return 2; }
  return 0;
}
// 冲量接触：r 为相对质心位置，i0..i2 为机体系主惯量的倒数，返回法向撞击速度
fn bounce(b, rx, ry, rz, i0, i1, i2, rest, mu) {
  let vx = b[3] + b[11] * rz - b[12] * ry; let vy = b[4] + b[12] * rx - b[10] * rz; let vz = b[5] + b[10] * ry - b[11] * rx; let vn = vx * nx + vy * ny + vz * nz; let psh = pen > 0.02 ? min(2.5, (pen - 0.02) * 12) : 0; if (vn > psh) { return 0; }
  let hit = vn < 0 ? -vn : 0; let e = vn < -1.2 ? rest : 0; let j = eff(rx, ry, rz, nx, ny, nz, i0, i1, i2); let jn = (psh - (1 + e) * vn) / j; if (vn >= 0) { jn = (psh - vn) / j; } kick(b, rx, ry, rz, nx * jn, ny * jn, nz * jn, i0, i1, i2);
  let tx = vx - vn * nx; let ty = vy - vn * ny; let tz = vz - vn * nz; let tl = sqrt(tx * tx + ty * ty + tz * tz); if (tl > 0.0001) { tx = tx / tl; ty = ty / tl; tz = tz / tl; let jt = min(mu * jn, tl / eff(rx, ry, rz, tx, ty, tz, i0, i1, i2)); kick(b, rx, ry, rz, -tx * jt, -ty * jt, -tz * jt, i0, i1, i2); }
  return hit;
}
fn eff(rx, ry, rz, x, y, z, i0, i1, i2) { let cx = ry * z - rz * y; let cy = rz * x - rx * z; let cz = rx * y - ry * x; let u = a00 * cx + a10 * cy + a20 * cz; let v = a01 * cx + a11 * cy + a21 * cz; let w = a02 * cx + a12 * cy + a22 * cz; return 1 + u * u * i0 + v * v * i1 + w * w * i2; }
fn kick(b, rx, ry, rz, jx, jy, jz, i0, i1, i2) { b[3] += jx; b[4] += jy; b[5] += jz; let cx = ry * jz - rz * jy; let cy = rz * jx - rx * jz; let cz = rx * jy - ry * jx; let u = (a00 * cx + a10 * cy + a20 * cz) * i0; let v = (a01 * cx + a11 * cy + a21 * cz) * i1; let w = (a02 * cx + a12 * cy + a22 * cz) * i2; b[10] += a00 * u + a01 * v + a02 * w; b[11] += a10 * u + a11 * v + a12 * w; b[12] += a20 * u + a21 * v + a22 * w; }
// ---------- 脱落
fn detach(S, i, px, py, pz) { // 部件 i 离开机体，成为独立刚体，速度取它所在位置的速度加上确定的扰动
  if (S.at[i] != 1) { return null; } S.at[i] = 0; let p = PART[i]; for (let c = 0; c < len(PART); c += 1) { if (PART[c].on == p.node && S.at[c] == 1) { S.at[c] = 2; } } // 2：随父部件一起离开
  let b = S.b; let c = p.box; rot_of(b); let q = [b[6], b[7], b[8], b[9]]; let cx = c[0]; let cy = c[1]; let cz = c[2]; let bi = indexof(BL, p.node); if (bi >= 0) { let a = S.ra + bi * 1.570796; let r = RR * 0.55; cx = HUB[0] + cos(a) * r; cy = HUB[1]; cz = HUB[2] - sin(a) * r; let hs = sin(a / 2); let hc = cos(a / 2); q = [b[6] * hc - b[8] * hs, b[7] * hc + b[9] * hs, b[8] * hc + b[6] * hs, b[9] * hc - b[7] * hs]; }
  let rx = a00 * cx + a01 * cy + a02 * cz; let ry = a10 * cx + a11 * cy + a12 * cz; let rz = a20 * cx + a21 * cy + a22 * cz; let vx = b[3] + b[11] * rz - b[12] * ry; let vy = b[4] + b[12] * rx - b[10] * rz; let vz = b[5] + b[10] * ry - b[11] * rx; let s = i * 17 + S.k; let e = S.ex >= 0 ? 1 : 0.35; let wx = b[10]; let wy = b[11]; let wz = b[12];
  if (bi >= 0) { let sp = S.om * PRM.rspeed * RR * 0.26; let tx = -a00 * sin(S.ra + bi * 1.570796) - a02 * cos(S.ra + bi * 1.570796); let ty = -a10 * sin(S.ra + bi * 1.570796) - a12 * cos(S.ra + bi * 1.570796); let tz = -a20 * sin(S.ra + bi * 1.570796) - a22 * cos(S.ra + bi * 1.570796); vx += tx * sp + (h01(s) - 0.5) * 5; vy += ty * sp + 2 + h01(s + 1) * 6; vz += tz * sp + (h01(s + 2) - 0.5) * 5; wx += (h01(s + 3) - 0.5) * 9; wy += S.om * PRM.rspeed * 0.4; wz += (h01(s + 4) - 0.5) * 9; }
  else { let l = sqrt(rx * rx + ry * ry + rz * rz) + 0.3; let k = e * (3 + 4 * h01(s)) * (p.fling == null ? 1 : p.fling); vx += rx / l * k + (h01(s + 1) - 0.5) * 3 * e; vy += abs(ry) / l * k * 0.7 + (1.5 + 3 * h01(s + 2)) * e * (p.fling == null ? 1 : p.fling); vz += rz / l * k + (h01(s + 3) - 0.5) * 3 * e; wx += (h01(s + 4) - 0.5) * 8 * e; wy += (h01(s + 5) - 0.5) * 8 * e; wz += (h01(s + 6) - 0.5) * 8 * e; }
  push(S.det, { p: i, z: 0, h: [c[3], c[4], c[5]], b: [b[0] + rx, b[1] + ry, b[2] + rz, vx, vy, vz, q[0], q[1], q[2], q[3], wx, wy, wz] }); log(S, 3, b[0] + rx, b[1] + ry, b[2] + rz, 1, vx, vy, vz);
}
fn explode(S, sp) {
  if (S.ex >= 0) { return null; } S.ex = S.k; S.eng = 0; S.tail = 0; S.smoke = 1; S.dm[0] = 1; let b = S.b; log(S, 2, b[0], b[1], b[2], sp, b[3], b[4], b[5]); for (let i = 1; i < len(PART); i += 1) { if (S.at[i] == 1) { S.dm[i] = max(S.dm[i], 0.35 + 0.65 * h01(i * 5 + 2)); if (PART[i].keep != true) { detach(S, i, 0, 0, 0); } } }
  for (let c = 0; c < len(CHK); c += 1) { let s = c * 13 + S.k; let a = h01(s) * 6.283; let v = 3 + 8 * h01(s + 1); let h = CHK[c].h; push(S.det, { p: 1000 + c, z: 0, h: h, b: [b[0] + cos(a) * 0.8, b[1] + 0.3 + h01(s + 6) * 0.7, b[2] + sin(a) * 0.8, b[3] * 0.4 + cos(a) * v, 3 + 8 * h01(s + 2), b[5] * 0.4 + sin(a) * v, h01(s + 3), h01(s + 4), h01(s + 5), 0.6, (h01(s + 7) - 0.5) * 22, (h01(s + 8) - 0.5) * 22, (h01(s + 9) - 0.5) * 22] }); }
  b[3] = b[3] * 0.62; b[4] = max(b[4] * 0.2, -2) + 1.6; b[5] = b[5] * 0.62; b[10] = b[10] * 0.5; b[11] = b[11] * 0.35; b[12] = b[12] * 0.5;
}
fn log(S, kind, x, y, z, m, vx, vy, vz) { if (S.k > logk) { push(LOG, [S.k * DT, kind, x, y, z, m, vx, vy, vz]); } }
fn hurt(S, i, v, x, y, z) {
  let p = PART[i]; if (v < p.limit) { return null; } let d = (v - p.limit) / p.limit; S.dm[i] = min(1, S.dm[i] + d * 0.8); S.hit = max(S.hit, v); log(S, 1, x, y, z, min(1.5, v / 8), S.b[3], S.b[4], S.b[5]);
  if (v > PRM.boom && (i == 0 || v > PRM.boom * 1.3)) { explode(S, v); return null; }
  if (i == 0) { if (S.dm[0] >= 1) { explode(S, v); } } else if (S.dm[i] >= 1 && S.at[i] == 1) { detach(S, i, x, y, z); if (p.node == "boom" || p.node == "trotor" || p.node == "fin") { S.tail = 0; } }
}
// ---------- 每一步
fn event(S, e) { let k = e[1]; if (k == 1) { S.w = [e[2], e[3]]; } else if (k == 2) { if (S.fk == 0) { S.fk = e[2]; S.flt = S.k; } } }
fn step(S, CTL, EV) { // CTL: [[步号, 总距, 纵向, 横向, 踏板], ...]  EV: [[步号, 类别, ...], ...]
  S.k += 1; let k = S.k; while (S.ci < len(CTL) && CTL[S.ci][0] <= k) { let c = CTL[S.ci]; S.u = [c[1], c[2], c[3], c[4]]; S.ci += 1; } while (S.ei < len(EV) && EV[S.ei][0] <= k) { event(S, EV[S.ei]); S.ei += 1; }
  if (S.rest < 60 || S.ex < 0) { craft(S); } let mv = false; for (let d of S.det) { if (d.z < 40) { debris(d); mv = true; } } if (k % 4 == 0) { trace(S, mv); } if (k > logk) { logk = k; }
}
fn craft(S) {
  let b = S.b; let u = S.u; let t = S.k * DT; rot_of(b); if (S.k % 15 == 1 || len(near) + len(neart) > 0 && S.k % 5 == 1) { near = []; for (let o of OBS) { let r = 9 + max(o[3], o[5]) * 1.4; if (abs(o[0] - b[0]) < r && abs(o[2] - b[2]) < r) { push(near, o); } } neart = []; for (let o of TREES) { if (abs(o[0] - b[0]) < 11 && abs(o[2] - b[2]) < 11 && b[1] - o[1] < o[3] + 3) { push(neart, o); } } }
  // 故障的发展：征兆在前，失效在后
  if (S.fk > 0) { let ft = (S.k - S.flt) * DT; if (S.ex < 0) { S.smoke = min(0.75, ft * 0.8); } if (S.fk == 1) { S.tail = min(S.tail, max(0, 1.1 - ft / 1.1)); } else if (S.fk == 2) { if (ft > 0.7) { S.eng = 0; } } else if (S.fk == 3 && ft > 0.6 && S.bl[2] == 1 && S.nb == 4) { lose_blade(S, 2, 0.8); } }
  let gust = S.w[0] * (1 + 0.22 * sin(t * 0.9 + 1) + 0.14 * sin(t * 2.3 + 0.4) + 0.08 * sin(t * 4.1)); let wa = S.w[1] * 0.0174533; let wx = -sin(wa) * gust; let wz = cos(wa) * gust; // 风向为来向
  let g = hgt(b[0], b[2]); let agl = b[1] - g - PRM.stand; if (S.nb == 0) { S.eng = 0; } let target = S.eng > 0 ? 1.02 - 0.05 * u[0] : 0; let tau = S.eng > 0 ? PRM.spool : S.ex >= 0 || S.nb == 0 ? 0.5 : 4.5; S.om += (target - S.om) * DT / tau; if (S.om < 0.002) { S.om = 0; } let om2 = S.om * S.om; let ne = S.nb / 4; ne = ne * ne;
  S.ra = (S.ra + S.om * PRM.rspeed * DT) % 6.2831853; S.ta = (S.ta + S.om * PRM.tspeed * (0.15 + 0.85 * S.tail) * DT) % 6.2831853;
  let ge = 1 + 0.16 * exp(-max(0, agl) / 3); let T = GR * 2 * max(0, u[0]) * om2 * ne * ge; let rvx = b[3] - wx; let rvz = b[5] - wz; let sp = sqrt(rvx * rvx + rvz * rvz + b[4] * b[4]); let dr = 0.035 + 0.011 * sp;
  b[3] += (a01 * T - rvx * dr) * DT; b[4] += (a11 * T - GR - b[4] * (0.05 + 0.3 * om2 * ne + 0.01 * sp)) * DT; b[5] += (a21 * T - rvz * dr) * DT;
  let air = agl > 0.12 ? 1 : max(0, agl) / 0.12 * 0.6; let au = om2 * ne * min(1, T / 6 + 0.15); let ins = PRM.unstable * PRM.unstable * om2 * ne * air; let mr = PRM.roll * u[2] * au; let mp = -PRM.pitch * u[1] * au; let my = -(PRM.torque * (0.25 + 1.5 * u[0]) * om2 * ne) + S.tail * om2 * (PRM.torque * (0.25 + 1.5 * u[0]) - PRM.yaw * u[3]);
  let tb = (0.35 + 0.13 * S.w[0]) * PRM.rough * om2 * air; mr += tb * (sin(t * 3.7 + 0.6) + 0.8 * sin(t * 8.3 + 2.1) + 0.6 * sin(t * 14.9 + b[0] * 0.3)); mp += tb * (sin(t * 4.4 + 1.9) + 0.8 * sin(t * 7.1) + 0.6 * sin(t * 13.3 + b[2] * 0.3)); // 湍流
  if (S.nb < 4 && S.nb > 0) { mr += 26 * om2 * cos(S.ra); mp += 26 * om2 * sin(S.ra); } if (S.fk == 1 && S.tail > 0.02) { let q = 1.5 * (1 - S.tail); mr += q * sin(t * 47); mp += q * cos(t * 39); }
  // 风标效应：机身趋向相对风
  let sl = rvx * a02 + rvz * a22; my -= sl * 0.045 * (S.at[part_boom()] == 1 ? 1 : 0); let ga = air > 0.5 ? 1 : 0.25; if (S.ex >= 0) { ga = 0; }
  b[10] += (a00 * mr * ga + a01 * my * air + a02 * mp * ga + ins * a21) * DT; b[11] += (a10 * mr * ga + a11 * my * air + a12 * mp * ga) * DT; b[12] += (a20 * mr * ga + a21 * my * air + a22 * mp * ga - ins * a01) * DT; let dp = 1 - (S.ex >= 0 ? 0.25 : 1.15) * DT; let dy = 1 - (S.tail > 0.3 ? 1.5 : 0.32) * DT; let wy = b[10] * a01 + b[11] * a11 + b[12] * a21; b[10] = (b[10] - wy * a01) * dp + wy * a01 * dy; b[11] = (b[11] - wy * a11) * dp + wy * a11 * dy; b[12] = (b[12] - wy * a21) * dp + wy * a21 * dy;
  b[0] += b[3] * DT; b[1] += b[4] * DT; b[2] += b[5] * DT; spin_q(b);
  if (agl < 7.5 || len(near) + len(neart) > 0) { contacts(S, b); } else { S.rest = 0; }
}
let pboom = -2; fn part_boom() { if (pboom < -1) { pboom = part_no("boom"); } return pboom < 0 ? 0 : pboom; }
fn contacts(S, b) {
  rot_of(b); let n = 0; let low = 0;
  for (let i = 0; i < NP; i += 1) { let o = i * 5; let pi = PTS[o + 3]; if (S.at[pi] != 1) { continue; } let x = PTS[o]; let y = PTS[o + 1]; let z = PTS[o + 2]; let rx = a00 * x + a01 * y + a02 * z; let ry = a10 * x + a11 * y + a12 * z; let rz = a20 * x + a21 * y + a22 * z; let k = touch(b[0] + rx, b[1] + ry, b[2] + rz); if (k == 0) { continue; }
    n += 1; low = max(low, pen); let px = pen; let v = bounce(b, rx, ry, rz, 0.83, 0.17, 0.18, 0.12, S.ex >= 0 ? 0.62 : 0.55); if (v > PTS[o + 4]) { hurt(S, pi, v, b[0] + rx, b[1] + ry, b[2] + rz); } }
  if (n > 0) { b[1] += max(0, low - 0.04) * 0.25; let q = S.ex >= 0 ? 0.985 : 0.995; b[10] = b[10] * q; b[11] = b[11] * q; b[12] = b[12] * q; }
  let e = b[3] * b[3] + b[4] * b[4] + b[5] * b[5] + 0.5 * (b[10] * b[10] + b[11] * b[11] + b[12] * b[12]); if (S.ex >= 0 && n > 1 && e < 0.06) { S.rest += 1; } else { S.rest = 0; } if (S.ex < 0 && n > 3 && S.u[0] < 0.2 && e < 0.03) { b[3] = 0; b[4] = 0; b[5] = 0; b[10] = 0; b[11] = 0; b[12] = 0; }
  if (S.nb > 0 && S.om > 0.08) { for (let i = 0; i < 4; i += 1) { if (S.bl[i] != 1) { continue; } let a = S.ra + i * 1.570796; let c = cos(a); let s = -sin(a); for (let f of [1, 0.6]) { let x = HUB[0] + c * RR * f; let z = HUB[2] + s * RR * f; let wx = b[0] + a00 * x + a01 * HUB[1] + a02 * z; let wy = b[1] + a10 * x + a11 * HUB[1] + a12 * z; let wz = b[2] + a20 * x + a21 * HUB[1] + a22 * z; let k = touch(wx, wy, wz); if (k == 0) { for (let t of neart) { let dx = wx - t[0]; let dz = wz - t[2]; let r = t[3] * 0.24; if (wy - t[1] < t[3] && wy - t[1] > t[3] * 0.2 && dx * dx + dz * dz < r * r) { k = 3; } } } if (k > 0) { log(S, 1, wx, wy, wz, 1, 0, 3, 0); lose_blade(S, i, 1); break; } } } }
  for (let t of neart) { let dx = b[0] - t[0]; let dz = b[2] - t[2]; let r = t[3] * 0.2 + 1; if (dx * dx + dz * dz < r * r) { b[3] = b[3] * 0.94; b[4] = b[4] * 0.96; b[5] = b[5] * 0.94; hurt(S, 0, sqrt(b[3] * b[3] + b[5] * b[5]) * 0.8, b[0], b[1], b[2]); } }
}
fn lose_blade(S, i, d) { if (S.bl[i] != 1) { return null; } let pi = part_no(BL[i]); S.dm[pi] = d; detach(S, pi, 0, 0, 0); S.bl[i] = 0; S.nb -= 1; S.om = S.om * 0.72; let s = S.k + i; let b = S.b; b[10] += (h01(s) - 0.5) * 3 * S.om; b[12] += (h01(s + 1) - 0.5) * 3 * S.om; b[11] -= 0.8 * S.om; }
fn debris(d) {
  let b = d.b; let h = d.h; b[4] -= GR * DT; let sp = sqrt(b[3] * b[3] + b[4] * b[4] + b[5] * b[5]); let q = 1 - min(0.2, (0.06 + 0.012 * sp / (h[0] + h[1] + h[2])) * DT * 2); b[3] = b[3] * q; b[4] = b[4] * q; b[5] = b[5] * q; b[0] += b[3] * DT; b[1] += b[4] * DT; b[2] += b[5] * DT; spin_q(b); let r = sqrt(h[0] * h[0] + h[1] * h[1] + h[2] * h[2]); if (b[1] - r > hgt(b[0], b[2]) + 0.3 && len(near) == 0) { d.z = 0; return null; }
  rot_of(b); let i0 = 3 / (h[1] * h[1] + h[2] * h[2] + 0.01); let i1 = 3 / (h[0] * h[0] + h[2] * h[2] + 0.01); let i2 = 3 / (h[0] * h[0] + h[1] * h[1] + 0.01); let n = 0; let low = 0;
  for (let c = 0; c < 8; c += 1) { let x = c % 2 == 0 ? h[0] : -h[0]; let y = c % 4 < 2 ? h[1] : -h[1]; let z = c < 4 ? h[2] : -h[2]; let rx = a00 * x + a01 * y + a02 * z; let ry = a10 * x + a11 * y + a12 * z; let rz = a20 * x + a21 * y + a22 * z; if (touch(b[0] + rx, b[1] + ry, b[2] + rz) == 0) { continue; } n += 1; low = max(low, pen); bounce(b, rx, ry, rz, i0, i1, i2, 0.28, 0.6); }
  if (n > 0) { b[1] += max(0, low - 0.03) * 0.3; b[10] = b[10] * 0.975; b[11] = b[11] * 0.975; b[12] = b[12] * 0.975; b[3] = b[3] * 0.992; b[5] = b[5] * 0.992; } let e = b[3] * b[3] + b[4] * b[4] + b[5] * b[5] + 0.1 * (b[10] * b[10] + b[11] * b[11] + b[12] * b[12]) * r; if ((n > 1 && e < 0.12) || (n > 0 && e < 0.05)) { d.z += 1; } else { d.z = 0; }
}
// 每 1/30 秒留下一条过程记录：旋翼下洗、机身位置、烟火强度
fn trace(S, mv) { if (S.k <= logk) { return null; } let b = S.b; push(LOG, [S.k * DT, 0, b[0], b[1], b[2], S.om * S.om * S.u[0] * (S.nb / 4), b[3], b[4], b[5], hgt(b[0], b[2]), S.smoke, S.ex >= 0 ? (S.k - S.ex) * DT : -1, a01, a21]); }
fn lean(S) { // 供传感器使用：机头水平方向与倾斜分量
  let b = S.b; rot_of(b); let l = sqrt(a00 * a00 + a20 * a20); if (l < 0.0001) { l = 0.0001; } let fx = a00 / l; let fz = a20 / l; let rx = -fz; let rz = fx;
  return { hdg: (atan2(fx, -fz) * 57.29578 + 360) % 360, lf: a01 * fx + a21 * fz, lr: a01 * rx + a21 * rz, lfr: -(b[10] * a02 + b[11] * a12 + b[12] * a22), lrr: b[10] * a00 + b[11] * a10 + b[12] * a20, yr: -b[11], vf: b[3] * fx + b[5] * fz, vr: b[3] * rx + b[5] * rz, vy: b[4], up: a11 };
}
