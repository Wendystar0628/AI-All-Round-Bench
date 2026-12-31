// 画布上的部分：脉宽起伏的竖条、两岸的三相波形、膝关节和电机的转子、电池出来的铜线、进电机的三相线
import { clamp, lerp, smooth } from '../draw.js';
import { COIL, PALE, PHASE, amps } from './layout.js';

const TAU = Math.PI * 2, D = Math.PI / 180;

// 过给定点的平滑曲线，等距取点，带法线和走过的路程
function curve(points, step = 14) {
  const p = [points[0], ...points, points.at(-1)], raw = [], line = [];
  for (let i = 1; i < p.length - 2; i++) for (let j = 0; j < 24; j++) {
    const t = j / 24;
    raw.push([0, 1].map((k) => 0.5 * (2 * p[i][k] + (p[i + 1][k] - p[i - 1][k]) * t + (2 * p[i - 1][k] - 5 * p[i][k] + 4 * p[i + 1][k] - p[i + 2][k]) * t * t + (3 * p[i][k] - p[i - 1][k] - 3 * p[i + 1][k] + p[i + 2][k]) * t ** 3)));
  }
  raw.push(points.at(-1));
  let s = 0, next = 0;
  for (let i = 1; i < raw.length; i++) {
    const a = raw[i - 1], b = raw[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    for (; l && next <= s + l; next += step) { const k = (next - s) / l; line.push({ x: a[0] + (b[0] - a[0]) * k, y: a[1] + (b[1] - a[1]) * k, s: next }); }
    s += l;
  }
  line.forEach((q, i) => { const a = line[Math.max(0, i - 2)], b = line[Math.min(line.length - 1, i + 2)], l = Math.hypot(b.x - a.x, b.y - a.y); q.nx = (b.y - a.y) / l; q.ny = (a.x - b.x) / l; });
  return line;
}
const trace = (g, list) => { g.beginPath(); list.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); };

export function flow(L, { knee, battery }) {
  const banks = L.banks.map((b) => {
    const line = curve(b.points), start = b.close.length > 1 && L.w > 1000 ? 0 : line[0].s;
    for (const q of line) q.swell = L.w > 1000 ? smooth(clamp((q.s - start - (b.side < 0 ? 900 : 0) - b.from) / (b.to - b.from))) : 1;
    return { ...b, line, k: b.k ?? 0.75 };
  });
  /* ---------- 垫底 ---------- */
  function back(g, t, box) {
    g.fillStyle = '#d9e5f9';
    g.beginPath();
    const pitch = L.w > 1000 ? 24 : 15;
    for (let i = Math.floor(box[0] / pitch); i * pitch < box[1]; i++) { const w = pitch * (0.5 + 0.4 * Math.sin(TAU * ((i * pitch) / (pitch * 35) - t / 9))); g.rect(i * pitch + (pitch - w) / 2, -90, w, L.h + 180); }
    g.fill();
    if (knee.naturalWidth) {
      const k = L.motor.k / 3.404;
      g.drawImage(knee, L.motor.x - 184.5 * k, L.motor.y - 657.6 * k, 1900 * k, 1470 * k);
    }
    for (const { line, side, close, k: K } of banks) {
      for (const n of [2, 1, 0]) {
        g.beginPath();
        line.forEach((q, i) => { const d = side * ((11 + 12 * n) * K * (1 - q.swell) + q.swell * K * (34 + 40 * Math.sin(TAU * (q.s / (573 * K) - t / 5 - n / 3)))); g[i ? 'lineTo' : 'moveTo'](q.x + q.nx * d, q.y + q.ny * d); });
        for (const p of close) g.lineTo(...p);
        g.fillStyle = PALE[n];
        g.fill();
      }
      g.beginPath();
      line.forEach((q, i) => g[i ? 'lineTo' : 'moveTo'](q.x, q.y));
      for (const p of close) g.lineTo(...p);
      g.fillStyle = '#fff';
      g.fill();
    }
    // 板子落在底上的影子
    const b = L.board, r = b.d * 0.62, sh = g.createRadialGradient(b.x + 16, b.y + 26, r * 0.2, b.x + 16, b.y + 26, r);
    for (const [o, a] of [[0, 0.1], [0.55, 0.2], [0.78, 0.12], [1, 0]]) sh.addColorStop(o, `rgba(20,52,120,${a})`);
    g.fillStyle = sh;
    g.fillRect(b.x - r, b.y - r, r * 2.2, r * 2.2);
  }

  /* ---------- 电机：转子和轴画在图上，随角度转。图是平行投影，盘面上一点用一个仿射变换就能对上 ---------- */
  const { x: mx, y: my, k: mk } = L.motor, cs = Math.cos(32 * D), ss = Math.sin(32 * D), ct = Math.cos(20 * D), st = Math.sin(20 * D);
  const on = (u, v, z = 0) => [mx + mk * (cs * u - ss * z), my + mk * (ss * st * u - ct * v + cs * st * z)];
  const plate = (g, z, fn) => { const [x, y] = on(0, 0, z); g.save(); g.transform(mk * cs, mk * ss * st, 0, -mk * ct, x, y); fn(); g.restore(); };
  function rotor(g, angle, i) {
    // 线圈通了多少电
    COIL.forEach((a, n) => {
      const [x, y] = on(31 * Math.cos(a * D), 31 * Math.sin(a * D), 1);
      const glow = g.createRadialGradient(x, y, 0, x, y, mk * 15);
      glow.addColorStop(0, PHASE[n]);
      glow.addColorStop(1, `${PHASE[n]}00`);
      g.globalAlpha = 0.85 * Math.abs(i[n]);
      g.fillStyle = glow;
      g.fillRect(x - mk * 15, y - mk * 15, mk * 30, mk * 30);
    });
    g.globalAlpha = 1;
    plate(g, 0, () => {
      const disc = (r, c) => { g.beginPath(); g.arc(0, 0, r, 0, 7); g.fillStyle = c; g.fill(); };
      disc(22.6, '#c6d0e3');
      for (let n = 0; n < 10; n++) { g.beginPath(); g.arc(0, 0, 22, (n * 36 + 2 + angle) * D, (n * 36 + 34 + angle) * D); g.arc(0, 0, 17.6, (n * 36 + 34 + angle) * D, (n * 36 + 2 + angle) * D, true); g.fillStyle = n % 2 ? '#5e6d8e' : '#2f55c9'; g.fill(); }
      disc(17, '#28334d');
    });
  }
  function shaft(g, angle) {
    const r = 10.6, a = on(0, 0, 0), b = on(0, 0, 55), l = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l, w = mk * r * 0.975, tone = g.createLinearGradient(a[0] + nx * w, a[1] + ny * w, a[0] - nx * w, a[1] - ny * w);
    for (const [o, c] of [[0, '#5f6b7c'], [0.16, '#aab4c2'], [0.4, '#f4f7fb'], [0.62, '#cdd5e0'], [0.86, '#8995a6'], [1, '#6d798b']]) tone.addColorStop(o, c);
    g.fillStyle = tone;
    plate(g, 0, () => { g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill(); });
    trace(g, [[a[0] + nx * w, a[1] + ny * w], [b[0] + nx * w, b[1] + ny * w], [b[0] - nx * w, b[1] - ny * w], [a[0] - nx * w, a[1] - ny * w]]);
    g.fill();
    plate(g, 55, () => {
      g.beginPath(); g.arc(0, 0, r, 0, 7); g.fillStyle = '#7d8898'; g.fill();
      g.beginPath(); g.arc(0, 0, r - 1.2, 0, 7); g.fillStyle = '#dfe5ee'; g.fill();
      g.rotate(angle * D);
      g.fillStyle = '#ffde57';
      g.beginPath(); g.moveTo(8.4, 0); g.lineTo(1, 4.6); g.lineTo(1, 1.7); g.lineTo(-7.4, 1.7); g.lineTo(-7.4, -1.7); g.lineTo(1, -1.7); g.lineTo(1, -4.6); g.closePath(); g.fill();
      g.lineWidth = 0.7; g.strokeStyle = '#16223a'; g.stroke();
    });
  }

  /* ---------- 电线 ---------- */
  // 三相：依次错开三分之一个周期，各进一组线圈里离得近的一只。画在转子和轴之间
  const TIP = [125, -65, 175];
  function phases(g, i, pads, angle, reach) {
    if (!reach) return;
    const { a: A, l: long, line: wide } = L.wave, mid = curve([pads.V, ...L.river, on(-22, -38)], 5), end = mid.at(-1).s;
    COIL.forEach((deg, n) => {
      const tip = on(30 * Math.cos(TIP[n] * D), 30 * Math.sin(TIP[n] * D), 1), pad = pads['UVW'[n]], list = [];
      for (const q of mid) {
        if (q.s > end * reach) break;
        const up = smooth(clamp(q.s / (long * 0.9))), to = smooth(clamp((q.s - end + long * 0.7) / (long * 0.7))), d = A * up * Math.cos((angle - deg) * D - (TAU * q.s) / long);
        list.push([q.x + q.nx * d + (pad[0] - pads.V[0]) * (1 - up), q.y + q.ny * d + (pad[1] - pads.V[1]) * (1 - up)].map((v, k) => lerp(v, tip[k], to)));
      }
      trace(g, list);
      g.lineWidth = wide; g.strokeStyle = PHASE[n]; g.stroke();
      if (reach >= 1) { g.beginPath(); g.arc(...tip, wide * 0.95, 0, 7); g.fillStyle = '#fff'; g.fill(); g.lineWidth = wide * 0.7; g.stroke(); }
    });
  }

  const B = L.battery, bw = (B.h * 330) / 453;
  function wires(g, t, { pads, angle, show, copper, reach }) {
    const i = amps(angle);
    g.lineJoin = g.lineCap = 'round';
    g.globalAlpha = clamp((t - 0.1) / 0.4);
    rotor(g, angle, i);
    g.globalAlpha = 1;
    phases(g, i, pads, angle, reach);
    g.globalAlpha = clamp((t - 0.1) / 0.4);
    shaft(g, angle);
    g.globalAlpha = 1;
    // 直流：两根铜线，一去一回
    const c = B.wire * 1.4;
    [['P', 0.293, 0], ['N', 0.69, 1]].forEach(([k, u, n]) => {
      const [px, py] = pads[k], x = B.x + bw * u, y = B.up + n * B.wire * 2.3, far = Math.min(pads.P[0], pads.N[0]) - 44 + n * B.wire * 2.3, s = py < y ? -1 : 1;
      const list = [[x, B.y + 6], [x, y + c], [x + c, y], [far - c, y], [far, y + s * c], [far, py - s * c], [far + c, py], [px, py]];
      if (L.w < 1000) list.splice(1, 6, [x, y + c], [x + 2, y - 6], [px - 12, py + 18], [px - 6, py]);
      let len = 0;
      for (let q = 1; q < list.length; q++) len += Math.hypot(list[q][0] - list[q - 1][0], list[q][1] - list[q - 1][1]);
      trace(g, list);
      g.setLineDash(copper < 1 ? [len * copper, 1e4] : []);
      if (!copper) return;
      g.lineWidth = B.wire; g.strokeStyle = '#a85a2a'; g.stroke();
      g.lineWidth = B.wire * 0.62; g.strokeStyle = '#eda470'; g.stroke();
      if (copper < 1) return;
      g.lineCap = 'butt';
      g.setLineDash([B.wire * 1.4, B.wire * 1.7]);
      g.lineDashOffset = (n ? 1 : -1) * t * 34;
      g.lineWidth = B.wire * 0.34; g.strokeStyle = '#fff6ec'; g.stroke();
      g.lineCap = 'round';
    });
    g.setLineDash([]);
    if (battery.naturalWidth && show) { const k = lerp(0.8, 1, show); g.globalAlpha = show; g.drawImage(battery, B.x + (bw * (1 - k)) / 2, B.y + B.h * (1 - k), bw * k, B.h * k); g.globalAlpha = 1; }
  }
  /** 画面上一点对着转子的几度 */
  const turn = (x, y) => { const u = (x - mx) / (mk * cs); return Math.atan2(-((y - my) / mk - ss * st * u) / ct, u) / D; };
  function lead(g, k) {
    g.lineWidth = 1.4; g.strokeStyle = '#1d2c4e'; g.globalAlpha = k;
    for (const [x, y, u, v] of Object.values(L.labels)) { if (u == null) continue; trace(g, [[x, y], [u, v]]); g.stroke(); g.beginPath(); g.arc(u, v, 3.6, 0, 7); g.fillStyle = '#fff'; g.fill(); g.stroke(); }
    g.globalAlpha = 1;
  }
  return { back, wires, turn, lead };
}
