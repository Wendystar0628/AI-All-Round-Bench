// 声音素材：全部由算式合成，固定随机种子，结果每次相同。返回 {名称: [声道…]}（Float32Array，48 kHz）
export const SR = 48000;
const TAU = Math.PI * 2;
const rng = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const cl = (x, a, b) => x < a ? a : x > b ? b : x, sm = (a, b, x) => { const t = cl((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/** 双二阶滤波器；set 可逐块改变频率 */
class BQ {
  constructor(type, f, q = .707, g = 0) { this.type = type; this.x1 = this.x2 = this.y1 = this.y2 = 0; this.set(f, q, g); }
  set(f, q = .707, g = 0) {
    const w = TAU * cl(f, 5, SR * .47) / SR, c = Math.cos(w), s = Math.sin(w), a = s / (2 * q); let b0, b1, b2, a0, a1, a2;
    if (this.type === 'lp') { b0 = b2 = (1 - c) / 2; b1 = 1 - c; a0 = 1 + a; a1 = -2 * c; a2 = 1 - a; } else if (this.type === 'hp') { b0 = b2 = (1 + c) / 2; b1 = -(1 + c); a0 = 1 + a; a1 = -2 * c; a2 = 1 - a; } else if (this.type === 'bp') { b0 = a; b1 = 0; b2 = -a; a0 = 1 + a; a1 = -2 * c; a2 = 1 - a; }
    else { const A = Math.pow(10, g / 40); b0 = 1 + a * A; b1 = -2 * c; b2 = 1 - a * A; a0 = 1 + a / A; a1 = -2 * c; a2 = 1 - a / A; }
    this.b0 = b0 / a0; this.b1 = b1 / a0; this.b2 = b2 / a0; this.a1 = a1 / a0; this.a2 = a2 / a0;
  }
  run(x) { const y = this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2; this.x2 = this.x1; this.x1 = x; this.y2 = this.y1; this.y1 = y; return y; }
}
const N = s => Math.round(s * SR), buf = s => new Float32Array(N(s));
/** 首尾交叠成无缝循环 */
function loop(b, xf) { const x = N(xf), n = b.length - x, o = b.slice(0, n); for (let i = 0; i < x; i++) { const u = i / x * Math.PI / 2; o[i] = b[i] * Math.sin(u) + b[n + i] * Math.cos(u); } return o; }
function norm(chs, peak, rms) { let m = 0, e = 0, n = 0; for (const c of chs) for (let i = 0; i < c.length; i++) { const a = Math.abs(c[i]); if (a > m) m = a; e += a * a; n++; } const k = rms ? rms / Math.sqrt(e / n) : peak / m; for (const c of chs) for (let i = 0; i < c.length; i++) c[i] *= k; return chs; }
/** 缓慢起伏的平滑随机曲线（可循环） */
function wander(r, n, k) { const p = Array.from({ length: k }, r); return i => { const u = i / n * k, a = Math.floor(u) % k, f = u - Math.floor(u), s = f * f * (3 - 2 * f); return p[a] + (p[(a + 1) % k] - p[a]) * s; }; }
/** 一粒衰减正弦，写进循环缓冲（越界绕回） */
function grain(L, R, at, f, dec, aL, aR, f2 = f, ph = 0) { const n = L.length, m = Math.min(N(dec * 6), n); let p = ph; const d = Math.exp(-1 / (dec * SR)); let e = 1; for (let i = 0; i < m; i++) { const s = Math.sin(p) * e; const j = (at + i) % n; L[j] += s * aL; R[j] += s * aR; p += TAU * (f + (f2 - f) * i / m) / SR; e *= d; } }
function tick(L, R, r, at, len, aL, aR, lp = .5) { const n = L.length, m = N(len); let y = 0; for (let i = 0; i < m; i++) { y += ((r() * 2 - 1) - y) * lp; const e = (1 - i / m); const j = (at + i) % n; L[j] += y * e * e * aL; R[j] += y * e * e * aR; } }
const panG = p => [Math.cos((p + 1) * Math.PI / 4), Math.sin((p + 1) * Math.PI / 4)];

// —— 雨 ——
function rainFar(seed, s = 11) { return norm([0, 1].map(ch => { const r = rng(seed + ch * 71), b = buf(s + .6), h = new BQ('hp', 420, .6), l = new BQ('lp', 10500, .5), pk = new BQ('pk', 2900, .6, 3), w = wander(r, b.length, 9); for (let i = 0; i < b.length; i++) b[i] = l.run(pk.run(h.run(r() * 2 - 1))) * (.86 + .28 * w(i)); return loop(b, .6); }), 0, .11); }
function rainMid(seed, s = 9) { const r = rng(seed), L = buf(s), R = buf(s), n = L.length; for (let k = 0; k < 15000; k++) { const at = r() * n | 0, a = .05 + .95 * Math.pow(r(), 5), [p, q] = panG(r() * 2 - 1), f = 1400 * Math.pow(4.2, r()); grain(L, R, at, f, .0007 + .0016 * r(), a * p, a * q, f * 1.1, r() * 6); } const hL = new BQ('hp', 700), hR = new BQ('hp', 700); for (let i = 0; i < n; i++) { L[i] = hL.run(L[i]); R[i] = hR.run(R[i]); } return norm([L, R], 0, .09); }
/** 厚甲板上的雨点：短促发闷的叮、嗒 */
function rainMetal(seed, s = 10) { const r = rng(seed), L = buf(s), R = buf(s), n = L.length, M = [[740, 1690, 2870], [980, 2210, 3640], [560, 1330, 2540], [1240, 2790, 4460], [860, 1530, 3120]]; for (let k = 0; k < 2300; k++) { const at = r() * n | 0, a = .05 + .95 * Math.pow(r(), 6), [p, q] = panG((r() * 2 - 1) * .9), m = M[r() * 5 | 0], t = .66 * Math.pow(2.5, r()); m.forEach((f, j) => { const g = a * [.50, .40, .26][j] * (.4 + 1.2 * r()), d = [.0095, .0065, .004][j] * (.5 + 1.1 * r()); f *= .86 + .28 * r(); grain(L, R, at, f * t, d, g * p, g * q); }); tick(L, R, r, at, .0045, a * .95 * p, a * .95 * q, .7); } return norm([L, R], 0, .06); }
/** 积水地面：水泡声，音高微微上扬 */
function rainGround(seed, s = 9) { const r = rng(seed), L = buf(s), R = buf(s), n = L.length; for (let k = 0; k < 3400; k++) { const at = r() * n | 0, a = .05 + .95 * Math.pow(r(), 5), [p, q] = panG(r() * 2 - 1), f = 480 * Math.pow(4.6, r()); if (r() < .55) grain(L, R, at + N(.003), f, .004 + .009 * r(), a * .55 * p, a * .55 * q, f * (1.25 + .5 * r())); tick(L, R, r, at, .0022 + .003 * r(), a * .7 * p, a * .7 * q, .4 + .4 * r()); } return norm([L, R], 0, .06); }
/** 集装箱顶板：空腔的咚嗒声 */
function rainBox(seed, s = 10) { const r = rng(seed), L = buf(s), R = buf(s), n = L.length; for (let k = 0; k < 1500; k++) { const at = r() * n | 0, a = .06 + .94 * Math.pow(r(), 5), [p, q] = panG(r() * 2 - 1), f = 190 * Math.pow(2.6, r()); [[1, .7, .036], [2.31, .42, .022], [4.17, .25, .011]].forEach(([m, g, d]) => { g *= a * (.6 + .7 * r()); grain(L, R, at, f * m, d * (.7 + .7 * r()), g * p, g * q); }); tick(L, R, r, at, .003, a * .4 * p, a * .4 * q, .5); } return norm([L, R], 0, .06); }

// —— 海 ——
function seaLow(seed, s = 13) { return norm([0, 1].map(ch => { const r = rng(seed + ch * 37), b = buf(s + 1), l = new BQ('lp', 190, .6), l2 = new BQ('lp', 420, .6), h = new BQ('hp', 34, .7), w = wander(r, b.length, 11); let br = 0; for (let i = 0; i < b.length; i++) { br = br * .9985 + (r() * 2 - 1) * .04; b[i] = l2.run(l.run(h.run(br))) * (.55 + .9 * w(i)); } return loop(b, 1); }), 0, .13); }
function seaWash(seed, s = 17) { const r0 = rng(seed), hum = Array.from({ length: 15 }, () => [r0() * s, 1.3 + 2.4 * r0(), .35 + .65 * r0(), r0() * 1.4 - .7]); return norm([0, 1].map(ch => { const r = rng(seed + 9 + ch * 53), b = buf(s + .8), h = new BQ('hp', 230, .6), l = new BQ('lp', 1500, .5), l2 = new BQ('lp', 3000, .6); for (let i = 0; i < b.length; i++) { const t = i / SR; let e = .27; for (const [c, w, a, p] of hum) { let d = t - c; if (d > s / 2) d -= s; if (d < -s / 2) d += s; const u = d < 0 ? d / (w * .55) : d / (w * 1.5); if (u > -1 && u < 1) e += a * (.5 + .5 * Math.cos(Math.PI * u)) * (1 + (ch ? p : -p) * .7) * .8; } if (!(i & 63)) l.set(700 + 1500 * Math.min(1.4, e), .5); b[i] = l2.run(l.run(h.run(r() * 2 - 1))) * e; } return loop(b, .8); }), 0, .075); }
/** 落回水面的碎水 */
function patter(L, R, r, t0, t1, count, amp) { const n = L.length; for (let k = 0; k < count; k++) { const u = r(), t = t0 + (t1 - t0) * u, at = N(t); if (at >= n - 2000) continue; const a = amp * (.1 + .9 * Math.pow(r(), 4)) * Math.sin(Math.PI * Math.min(1, u * 1.02)), [p, q] = panG(r() * 1.6 - .8), f = 600 * Math.pow(5, r()); if (r() < .5) grain(L, R, at, f, .003 + .005 * r(), a * p * .6, a * q * .6, f * 1.3); tick(L, R, r, at, .002 + .003 * r(), a * p, a * q, .5); } }
/** 浪拍在腿上：短促的撞击 + 水花 + 回落 */
function splash(seed, s, big) {
  const r = rng(seed), L = buf(s), R = buf(s), n = L.length, f0 = 70 + 40 * r(), dly = [0, .06 + .05 * r()], on = .018 + .03 * r();
  [L, R].forEach((b, ch) => { const q = rng(seed * 7 + ch * 13 + 1), l = new BQ('lp', 5000, .6), h = new BQ('hp', 170, .6), pk = new BQ('pk', 900, .7, 4); for (let i = 0; i < n; i++) { const t = i / SR, a = sm(0, on, t) * Math.exp(-t / (.20 + .10 * big)), c = sm(.10, .5, t) * Math.exp(-Math.max(0, t - .4) / (.55 + .35 * big)) * .42, f = t * 24 + ch * 3.1, w = .72 + .28 * Math.sin(f) * Math.sin(f * .37 + seed); if (!(i & 63)) l.set(1100 + 6200 * Math.exp(-t / .22) + 1300 * sm(.15, .7, t), .6); b[i] = pk.run(l.run(h.run(q() * 2 - 1))) * (a * 1.0 + c * w) * .8; } });
  let ph = 0; for (let i = 0; i < Math.min(n, N(.6)); i++) { const t = i / SR; ph += TAU * (f0 * .55 + f0 * .7 * Math.exp(-t / .05)) / SR; const v = Math.sin(ph) * Math.exp(-t / .11) * .62; L[i] += v; R[i] += v; } patter(L, R, r, .35, Math.min(s - .1, 1.9), 260 * s | 0, .30);
  for (let i = 0; i < n; i++) { const e = sm(s, s - .35, i / SR); L[i] *= e; R[i] *= e; } return norm([L, R], .85);
}
/** 码头前沿：涌上来 → 拍碎 → 泡沫退下去的哗声 */
function quayWave(seed, s = 4.6) {
  const r = rng(seed), L = buf(s), R = buf(s), n = L.length, t1 = .42 + .18 * r(); [L, R].forEach((b, ch) => { const q = rng(seed * 11 + ch * 29 + 3), l = new BQ('lp', 900, .6), h = new BQ('hp', 120, .6), w = wander(q, n, 60); let br = 0; for (let i = 0; i < n; i++) { const t = i / SR, u = t - t1 - ch * .02, a = u < 0 ? .30 * Math.exp(u / .16) : Math.exp(-u / .30) * .95 + sm(0, .5, u) * Math.exp(-u / 1.25) * .46; if (!(i & 63)) l.set(u < 0 ? 420 + 900 * Math.exp(u / .12) : 900 + 5200 * Math.exp(-u / .30) + 1900 * sm(.2, 1.1, u), .55); br = br * .9 + (q() * 2 - 1) * .35; b[i] = l.run(h.run(br * .5 + (q() * 2 - 1) * .6)) * a * (.65 + .6 * w(i)) * sm(s, s - .8, t); } });
  let ph = 0; for (let i = 0; i < N(.7); i++) { const t = i / SR, j = i + N(t1); ph += TAU * (44 + 46 * Math.exp(-t / .06)) / SR; const v = Math.sin(ph) * Math.exp(-t / .16) * .55; if (j < n) { L[j] += v; R[j] += v; } } patter(L, R, r, t1 + .5, s - .6, 520, .16); return norm([L, R], .8);
}
/** 大浪：沉重一拍，水冲上大腿，再整片落回海面 */
function slap(seed, s = 7) {
  const r = rng(seed), L = buf(s), R = buf(s), n = L.length; [L, R].forEach((b, ch) => { const q = rng(seed * 5 + ch * 17 + 2), l = new BQ('lp', 3000, .55), h = new BQ('hp', 80, .6), lo = new BQ('lp', 240, .7), w = wander(q, n, 110); for (let i = 0; i < n; i++) { const t = i / SR, x = q() * 2 - 1, hit = sm(0, .005, t) * (Math.exp(-t / .07) * .9 + Math.exp(-t / .30) * .85), roar = sm(.05, .30, t) * Math.exp(-Math.max(0, t - .35) / .62) * .80 * (.6 + .6 * w(i)), fall = sm(1.0, 2.0, t) * Math.exp(-Math.max(0, t - 2.0) / 1.0) * .52 * (.5 + .85 * w(i)); if (!(i & 63)) l.set(900 + 7600 * Math.exp(-t / .20) + 2300 * sm(.1, .5, t) * Math.exp(-t / 1.6) + 2700 * sm(.9, 2.2, t), .55); b[i] = l.run(h.run(x)) * (hit * 1.35 + roar + fall) + lo.run(x) * Math.exp(-t / .36) * 2.5 * sm(0, .010, t); } });
  let ph = 0; for (let i = 0; i < N(1.6); i++) { const t = i / SR; ph += TAU * (31 + 52 * Math.exp(-t / .085)) / SR; const v = Math.sin(ph) * (Math.exp(-t / .34) * .72) * sm(0, .004, t); L[i] += v; R[i] += v; } patter(L, R, r, .9, 4.8, 3000, .40); for (let i = 0; i < n; i++) { const e = sm(s, s - 1.4, i / SR); L[i] = Math.tanh(L[i] * 1.15) * e; R[i] = Math.tanh(R[i] * 1.15) * e; } return norm([L, R], .97);
}

// —— 雷 ——
function thunder(seed, near, s = 11) {
  const r = rng(seed), rolls = [], L = buf(s), R = buf(s), n = L.length; let t = near ? .05 : .15; while (t < s - 2.5) { rolls.push([t, .10 + .5 * r() * (near ? 1 : 1.4), (near ? 1 : .8) * Math.exp(-t / (near ? 2.9 : 4.4)) * (.35 + .75 * r()), r() * 1.6 - .8]); t += .16 + .62 * r() * (1 + t * .12); }
  [L, R].forEach((b, ch) => { const q = rng(seed * 3 + ch * 41 + 5), l1 = new BQ('lp', 160, .6), l2 = new BQ('lp', 900, .6), h = new BQ('hp', 26, .7), md = new BQ('bp', near ? 240 : 210, .42); let br = 0; for (let i = 0; i < n; i++) { const tt = i / SR; let e = 0; for (const [c, w, a, p] of rolls) { const u = tt - c; if (u > 0 && u < w * 14) e += a * sm(0, near ? .03 + w * .25 : .12 + w * .5, u) * Math.exp(-u / (w * 2.1 + .22)) * (1 + (ch ? p : -p) * .55); } const x = q() * 2 - 1; br = br * .9965 + x * .06; if (!(i & 127)) { const k = near ? Math.exp(-tt / 1.5) : 0; l1.set((near ? 165 : 125) + 260 * k + (near ? 0 : 60 * Math.exp(-tt / 3)), .6); l2.set((near ? 420 : 300) + 3200 * k, .6); } b[i] = h.run(l1.run(br) * (near ? 1.25 : 1.5) * e + l2.run(md.run(x)) * e * (near ? 3.4 * Math.exp(-tt / 1.7) + .62 : 1.7 * Math.exp(-tt / 5) + .3)); } });
  if (near) { // 炸裂：一串极短的宽带脉冲
    const cr = [[0, 1, 0], [.011, .62, .2], [.026, .85, .3], [.044, .55, -.2], [.063, .95, -.35], [.090, .50, .5], [.121, .74, -.1], [.158, .42, .35], [.205, .60, .55], [.262, .46, -.5], [.335, .52, -.3], [.42, .34, .2], [.53, .38, .4], [.66, .24, -.3], [.83, .22, .1], [1.05, .15, -.4]]; for (const [c, a, p] of cr) { const [gL, gR] = panG(p), q = rng(seed + c * 1e4 | 0), dec = .014 + .075 * q(), h = new BQ('hp', 150 + 260 * q(), .7), l = new BQ('lp', 9000 - 5500 * Math.min(1, c * 2.5), .6), at = N(c + .001); for (let i = 0; i < N(dec * 7); i++) { const u = i / SR, v = l.run(h.run(q() * 2 - 1)) * a * sm(0, .0007, u) * Math.exp(-u / dec) * 1.25; if (at + i < n) { L[at + i] += v * gL * 1.3; R[at + i] += v * gR * 1.3; } } }
    let ph = 0; for (let i = 0; i < N(1.2); i++) { const u = i / SR; ph += TAU * (36 + 60 * Math.exp(-u / .07)) / SR; const v = Math.sin(ph) * Math.exp(-u / .30) * .55; L[i] += v; R[i] += v; }
    [L, R].forEach((b, ch) => { const q = rng(seed + 900 + ch), l = new BQ('lp', 900, .6), h = new BQ('hp', 70, .7); for (let i = 0; i < N(2.6); i++) { const u = i / SR; if (!(i & 63)) l.set(420 + 2400 * Math.exp(-u / .28), .6); b[i] += l.run(h.run(q() * 2 - 1)) * sm(0, .02, u) * Math.exp(-u / .46) * .95; } });
  }
  for (let i = 0; i < n; i++) { const e = sm(s, s - 3, i / SR); L[i] = Math.tanh(L[i] * (near ? 1.25 : 1)) * e; R[i] = Math.tanh(R[i] * (near ? 1.25 : 1)) * e; } return norm([L, R], .97);
}

// —— 机器 ——
/** 直升机：四片桨叶的拍击、气流与涡轴啸叫。长度 = 整数圈，转速与画面一致（27.5 rad/s） */
export const ROT = 27.5 / TAU;
function heli(seed) {
  const rev = 24, s = rev / ROT, r = rng(seed), b = buf(s + .25), bp = 1 / (ROT * 4), l = new BQ('lp', 420, .7), l2 = new BQ('lp', 1700, .6), h2 = new BQ('hp', 260, .6), tone = [r() * 6, r() * 6, r() * 6], K = [1, .86, .95, .80]; let br = 0;
  for (let i = 0; i < b.length; i++) { const t = i / SR, u = t / bp, k = Math.floor(u) % 4, f = (u - Math.floor(u)) * bp, g = K[k]; const x = r() * 2 - 1; br = br * .93 + x * .30; const p = f - .010, thump = -p / .0052 * Math.exp(-p * p / (2 * .0052 * .0052)) * 1.5 * g; const wh = Math.exp(-Math.pow((f - .013) / .012, 2)); const air = l2.run(h2.run(x)) * (.13 + .62 * wh * g), body = l.run(br) * (.22 + 1.15 * wh * g); let wn = 0; [2280, 3415, 1140].forEach((F, j) => wn += Math.sin(TAU * F * t + tone[j] + .6 * Math.sin(t * 3.1 + j)) * [.016, .009, .012][j]); const tr = Math.sin(TAU * ROT * 4.1 * 4 * t) * .055 + Math.sin(TAU * ROT * 4.1 * 8 * t + 1) * .032 + Math.sin(TAU * ROT * 4.1 * 12 * t + 2) * .018; b[i] = thump * .62 + body * .75 + air * .55 + wn + tr; }
  return norm([loop(b, .25)], 0, .16);
}
/** 核动力炉：低频和声缓慢拍动，叶片掠过的风声 */
function reactor(seed) { const T = TAU / 1.15 * 2, r = rng(seed), b = buf(T + .5), P = [[46, 1], [92.3, .62], [138.4, .40], [184.9, .24], [276.5, .12], [369.2, .07]], f1 = new BQ('bp', 520, 1.1), f2 = new BQ('lp', 1300, .6), ph = P.map(() => r() * 6); for (let i = 0; i < b.length; i++) { const t = i / SR; let v = 0; P.forEach(([f, a], j) => { v += Math.sin(TAU * f * t + ph[j]) * a * (.80 + .20 * Math.sin(t * (.71 + j * .23) + j * 1.7)); }); const sw = .5 + .5 * Math.sin(t * 1.15 * 16); v = Math.tanh(v * .8) * .8 + f2.run(f1.run(r() * 2 - 1)) * (.20 + .34 * sw * sw) + (Math.sin(TAU * 612 * t + .8 * Math.sin(t * 1.15 * 2)) * .020 + Math.sin(TAU * 917 * t) * .010) * (.7 + .3 * sw); b[i] = v; } return norm([loop(b, .5)], 0, .17); }
/** 船体吱嘎：粘滑摩擦的脉冲串激励钢板共振 */
function creak(seed, s = 3.4) {
  const r = rng(seed), b = buf(s), n = b.length, F = [148, 236, 371, 590, 934].map(f => f * (.86 + .28 * r())), bank = F.map((f, i) => new BQ('bp', f, [18, 24, 30, 26, 20][i])), amp = [.9, 1, .8, .5, .25], len = 1.1 + 1.1 * r(), up = r() < .5; let next = .08, exc = 0; const drift = .9 + .2 * r();
  for (let i = 0; i < n; i++) { const t = i / SR, u = cl((t - .08) / len, 0, 1); if (t >= next && t < .08 + len) { const rate = (up ? 13 + 34 * u * u : 46 - 32 * Math.sqrt(u)) * (.8 + .4 * r()); next = t + 1 / rate; exc = Math.sin(Math.PI * Math.pow(u, .7)) * (.5 + .5 * r()); } const x = exc * (r() * 2 - 1); exc *= .9925; if (!(i & 255)) bank.forEach((q, j) => q.set(F[j] * (1 + (up ? .10 : -.12) * u) * drift, [18, 24, 30, 26, 20][j])); let v = 0; bank.forEach((q, j) => v += q.run(x) * amp[j]); b[i] = v; }
  const o = b.slice(); [[.071, .5], [.113, .42], [.173, .34], [.251, .27], [.367, .2]].forEach(([d, g]) => { const k = N(d); for (let i = k; i < n; i++) o[i] += b[i - k] * g; }); const l = new BQ('lp', 1500, .6); for (let i = 0; i < n; i++) o[i] = l.run(o[i]) * sm(s, s - .5, i / SR); return norm([o], .8);
}
/** 远处汽笛：两支低音，隔着雨幕与水面回响 */
function horn(seed, s = 9) {
  const r = rng(seed), b = buf(s), n = b.length, D = 3.1; for (const [f, a] of [[87.3, 1], [110.2, .75]]) { const ph = Array.from({ length: 9 }, () => r() * 6); for (let i = 0; i < N(D + 1); i++) { const t = i / SR, e = sm(0, .45, t) * sm(D + .8, D, t), v = f * (1 - .035 * Math.exp(-t / .18)) * (1 + .0016 * Math.sin(t * 9)); let x = 0; for (let k = 1; k <= 9; k++) x += Math.sin(TAU * v * k * t + ph[k - 1]) / Math.pow(k, 1.05 + .5 * (1 - e)); b[i] += x * a * e * (.93 + .07 * Math.sin(t * 31)); } }
  const o = new Float32Array(n), l = new BQ('lp', 520, .7), l2 = new BQ('lp', 700, .6); for (let i = 0; i < n; i++) o[i] = l.run(b[i]); const w = o.slice(); [[.31, .42], [.57, .36], [.93, .32], [1.37, .26], [1.94, .21], [2.63, .16], [3.41, .12]].forEach(([d, g]) => { const k = N(d); for (let i = k; i < n; i++) w[i] += o[i - k] * g; }); for (let i = 0; i < n; i++) w[i] = l2.run(w[i]) * sm(s, s - 2.5, i / SR); return norm([w], .8);
}
function white(seed, s = 8) { return [0, 1].map(ch => { const r = rng(seed + ch), b = buf(s + .3); for (let i = 0; i < b.length; i++) b[i] = (r() + r() - 1) * .8; return loop(b, .3); }); }

export const JOBS = {
  rainFar: () => rainFar(11), rainMid: () => rainMid(23), rainMetal: () => rainMetal(31), rainGround: () => rainGround(43), rainBox: () => rainBox(57), seaLow: () => seaLow(61), seaWash: () => seaWash(73), white: () => white(83),
  heli: () => heli(97), reactor: () => reactor(101), splash0: () => splash(3, 2.5, 0), splash1: () => splash(5, 2.8, .4), splash2: () => splash(8, 2.6, .2), splash3: () => splash(13, 3.2, .8), quay0: () => quayWave(17), quay1: () => quayWave(19, 5), quay2: () => quayWave(29, 4.2), slap: () => slap(37), thunderNear: () => thunder(41, true), thunderFar0: () => thunder(47, false), thunderFar1: () => thunder(53, false, 12), creak0: () => creak(59), creak1: () => creak(67, 3.8), creak2: () => creak(71, 3), horn: () => horn(79),
};
