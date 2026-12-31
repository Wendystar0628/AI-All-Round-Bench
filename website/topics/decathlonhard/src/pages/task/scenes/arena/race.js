// 双艇竞速：俯视的水面、赛道、检查点、悬浮艇、尾迹和碰撞。长 16000、宽 9000，左上角为原点
import { INK, YEL, TEAM, SCREEN, clamp, smooth, out, mix, turn, project, poly, round, disc, halo } from './flat.js';
export const LONG = 16000, WIDE = 9000, R = 400, GATE = 600;
export const SEA = { field: '#A9E3F0', deep: '#9DDEEC', wave: '#D9F5FA', rim: '#2FA6C4', road: 'rgba(255,255,255,.78)', mark: '#4FB4D0' };
export const loop = cp => [...cp, cp[0]];

// 水面：浅水青，一排排错开的短浪。超出赛场的地方留浅底
export function water(g, cam, { view = SCREEN, now = 0 } = {}) {
  const at = project(cam, view), [a, b] = at(0, 0), [c, d] = at(LONG, WIDE), s = cam.s;
  g.fillStyle = '#E4F1F8'; g.fillRect(view.x0, view.y0, view.x1 - view.x0, view.y1 - view.y0);
  if (a > view.x0 || b > view.y0 || c < view.x1 || d < view.y1) { g.fillStyle = 'rgba(13,23,47,.2)'; g.fillRect(a + 10, b + 14, c - a, d - b); }
  g.fillStyle = SEA.field; g.fillRect(a, b, c - a, d - b); g.save(); g.beginPath(); g.rect(a, b, c - a, d - b); g.clip();
  // 每 1000 单位一条深浅相间的水带，浪沿着它走
  const j0 = Math.max(0, Math.floor((view.y0 - b) / s / 500)), j1 = Math.min(17, Math.floor((view.y1 - b) / s / 500));
  g.fillStyle = SEA.deep; for (let j = j0; j <= j1; j++) if (j & 1) g.fillRect(a, b + j * 500 * s, c - a, 500 * s);
  g.strokeStyle = SEA.wave; g.lineWidth = Math.max(2, 34 * s); g.lineCap = 'round'; g.beginPath();
  for (let j = j0; j <= j1; j++) for (let i = -1; i < 17; i++) { const x = i * 1000 + (j % 4) * 270 + ((i * 7 + j * 5) % 5) * 60 + 60 * Math.sin(now * .8 + j), y = j * 500 + 250, X = a + x * s, Y = b + y * s, q = 95 * s; if (X < view.x0 - 4 * q || X > view.x1 + 4 * q) continue; g.moveTo(X - 2 * q, Y); g.quadraticCurveTo(X - q, Y - q * .9, X, Y); g.quadraticCurveTo(X + q, Y + q * .9, X + 2 * q, Y); }
  g.stroke(); g.restore(); const w = Math.max(4, 60 * s); g.lineWidth = w; g.strokeStyle = SEA.rim; g.strokeRect(a + w / 2, b + w / 2, c - a - w, d - b - w);
}
// 检查点之间的宽带，箭头指着行进方向
export function course(g, cam, cp, { view = SCREEN, wide = 820 } = {}) {
  const at = project(cam, view), s = cam.s, pts = loop(cp).map(p => at(...p)), w = wide * s;
  g.save(); g.lineJoin = g.lineCap = 'round'; const line = () => { g.beginPath(); pts.forEach(p => g.lineTo(...p)); g.closePath(); g.stroke(); };
  g.strokeStyle = SEA.rim; g.globalAlpha = .55; g.lineWidth = w + Math.max(4, w * .1); line(); g.globalAlpha = 1; g.strokeStyle = SEA.field; g.lineWidth = w; line(); g.strokeStyle = SEA.road; line();
  g.strokeStyle = SEA.mark; g.lineWidth = Math.max(2, w * .09); g.lineCap = 'butt'; g.lineJoin = 'miter'; const a = w * .17;
  pts.slice(1).forEach((p, i) => { const [x0, y0] = pts[i], L = Math.hypot(p[0] - x0, p[1] - y0), ang = Math.atan2(p[1] - y0, p[0] - x0), clear = (GATE + 300) * s, n = Math.max(1, Math.round((L - 2 * clear) / (w * 1.3))), step = (L - 2 * clear) / n; for (let j = 0; j < n; j++) { const u = clear + (j + .5) * step; g.save(); g.translate(x0 + Math.cos(ang) * u, y0 + Math.sin(ang) * u); g.rotate(ang); g.beginPath(); g.moveTo(-a, -a * 1.15); g.lineTo(a * .55, 0); g.lineTo(-a, a * 1.15); g.stroke(); g.restore(); } });
  g.restore();
}
/* 检查点，第 0 个是起终点，描黑白格。mine、foe 是两方竞速艇正要去第几个：点亮成所属方的颜色，同去一个时内外两环分色 */
export function gates(g, cam, cp, { view = SCREEN, mine = [], foe = [] } = {}) {
  const at = project(cam, view), r = GATE * cam.s;
  cp.forEach((p, i) => {
    const [x, y] = at(...p), m = mine.includes(i), f = foe.includes(i), on = m || f; if (x < view.x0 - 2 * r || x > view.x1 + 2 * r || y < view.y0 - 2 * r || y > view.y1 + 2 * r) return;
    g.save(); g.translate(x, y); disc(g, 0, 0, r); g.fillStyle = on ? YEL : '#fff'; g.fill();
    if (!i) { const n = 20; for (const [q, a, b] of [[0, 1, .86], [1, .86, .72]]) for (let j = 0; j < n; j++) { g.fillStyle = j + q & 1 ? '#fff' : INK; g.beginPath(); g.arc(0, 0, r * a, j * 2 * Math.PI / n, (j + 1) * 2 * Math.PI / n); g.arc(0, 0, r * b, (j + 1) * 2 * Math.PI / n, j * 2 * Math.PI / n, true); g.fill(); } }
    if (on) { const ring = (k, c, w) => { disc(g, 0, 0, r * k); g.lineWidth = r * w; g.strokeStyle = c; g.stroke(); }; ring(1.08, '#fff', .3); ring(1.08, TEAM[m ? 0 : 1].main, .18); if (m && f) ring(1.28, '#fff', .24), ring(1.28, TEAM[1].main, .18); }
    else if (i) { disc(g, 0, 0, r * .93); g.lineWidth = r * .14; g.strokeStyle = INK; g.stroke(); }
    if (r > 11) { g.fillStyle = INK; g.font = `700 ${r * (i ? 1.25 : 1.05)}px Bodoni`; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.fillText(i || cp.length, 0, r * (i ? .43 : .36)); }
    g.restore();
  });
}

// 某艇在回合 q（可带小数）的位置和艇首方向；b = { S: [状态], T: [折线], A: [角], M: [指令] }
export function pose(b, q) {
  const n = b.S.length - 1; q = clamp(q, 0, n); const k = Math.min(n - 1, Math.floor(q)), u = q - k, tr = b.T[k]; let p = tr.at(-1).slice(1);
  for (let i = 1; i < tr.length; i++) if (u <= tr[i][0]) { const [a, x, y] = tr[i - 1], [c, x1, y1] = tr[i], f = c > a ? (u - a) / (c - a) : 1; p = [mix(x, x1, f), mix(y, y1, f)]; break; }
  const a1 = b.A[k], a0 = k ? b.A[k - 1] : a1; return { x: p[0], y: p[1], a: turn(a0, a1, Math.min(1, u * 1.6)), k, u };
}
export const unpack = D => [0, 1, 2, 3].map(i => ({ S: D.S.map(r => r[i]), T: D.T.map(r => r[i]), A: D.A.map(r => r[i]), M: D.M.map(r => r[i]) }));

// 艇身，以碰撞圆半径 50 为单位、艇首朝右：外圈围裙，中间尖头甲板，艇尾两个风扇
const skirt = (g, o = 0) => { g.beginPath(); g.moveTo(53 + o, 0); g.bezierCurveTo(46 + o, -15 - o * .6, 31 + o * .4, -34 - o, 8, -38 - o); g.lineTo(-28, -40 - o); g.quadraticCurveTo(-45 - o, -40 - o, -45 - o, -25); g.lineTo(-45 - o, 25); g.quadraticCurveTo(-45 - o, 40 + o, -28, 40 + o); g.lineTo(8, 38 + o); g.bezierCurveTo(31 + o * .4, 34 + o, 46 + o, 15 + o * .6, 53 + o, 0); g.closePath(); };
const deck = g => { g.beginPath(); g.moveTo(41, 0); g.bezierCurveTo(34, -12, 22, -24, 3, -27); g.lineTo(-27, -28.5); g.quadraticCurveTo(-35, -28, -35, -20); g.lineTo(-35, 20); g.quadraticCurveTo(-35, 28, -27, 28.5); g.lineTo(3, 27); g.bezierCurveTo(22, 24, 34, 12, 41, 0); g.closePath(); };
/* 俯视的一艘艇。r 是碰撞圆半径（像素），两艘相距 2r 正好碰上。thrust 尾焰长短，boost 冲刺，shield 护盾，num 艇号，ghost 只留轮廓 */
export function ship(g, x, y, r, { team = 0, angle = 0, thrust = 0, boost = 0, shield = 0, num = '', alpha = 1, now = 0, ghost = 0 } = {}) {
  if (alpha <= 0) return;
  const { main, soft } = TEAM[team], s = r / 50, fine = r > 20, line = Math.min(15, 11 + 120 / r), beat = 1 + .1 * Math.sin(now * 47) + .06 * Math.sin(now * 71 + 1);
  g.save(); g.globalAlpha *= alpha; g.translate(x, y); g.scale(s, s); g.lineJoin = 'round';
  if (ghost) { g.rotate(angle); skirt(g); const a = g.globalAlpha; g.globalAlpha = a * .3; g.fillStyle = main; g.fill(); g.globalAlpha = a; g.lineWidth = 5; g.strokeStyle = main; g.stroke(); g.restore(); return; }
  g.save(); g.translate(4, 9); g.rotate(angle); g.fillStyle = 'rgba(13,50,80,.28)'; skirt(g, 6); g.fill(); g.restore();
  if (shield > 0) { disc(g, 0, 0, 69); g.fillStyle = team ? 'rgba(255,190,130,.4)' : 'rgba(143,203,255,.4)'; g.fill(); }
  g.rotate(angle); const L = boost ? 140 * beat : thrust > .02 ? (14 + 40 * thrust) * beat : 0;
  if (L) { const tongue = (y, w, l, f) => { g.fillStyle = f; g.beginPath(); g.moveTo(-42, y - w); g.quadraticCurveTo(-42 - l * .55, y - w * 1.15, -42 - l, y); g.quadraticCurveTo(-42 - l * .55, y + w * 1.15, -42, y + w); g.closePath(); g.fill(); }; for (const y of [-15, 15]) { tongue(y, 13, L, main); if (boost) tongue(y, 9.5, L * .82, YEL); tongue(y, 6.5, L * .55, '#fff'); } }
  if (r > 13) { skirt(g); g.strokeStyle = INK; g.lineWidth = line; g.stroke(); } skirt(g); g.strokeStyle = g.fillStyle = '#fff'; g.lineWidth = line - 6; g.stroke(); g.fill(); g.fillStyle = soft; g.fill();
  deck(g); if (fine) { g.strokeStyle = '#fff'; g.lineWidth = 5; g.stroke(); } g.fillStyle = main; g.fill();
  g.fillStyle = '#fff'; poly(g, [[37, 0], [21, -11.5], [25.5, 0], [21, 11.5]]); g.fill(); g.fillStyle = INK; poly(g, [[17, -8], [17, 8], [4, 15], [-1, 15], [-1, -15], [4, -15]]); g.fill();
  g.fillRect(-45, -30, 17, 60); for (const q of [-15, 15]) { disc(g, -36, q, 12); g.fillStyle = INK; g.fill(); disc(g, -36, q, 9); g.fillStyle = soft; g.fill(); if (r > 30) { g.save(); g.translate(-36, q); g.rotate(now * 9 * (q < 0 ? 1 : -1)); g.fillStyle = '#fff'; for (let i = 0; i < 3; i++) { g.rotate(Math.PI * 2 / 3); g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(4, -6, 8.5, -3); g.quadraticCurveTo(7, 2, 0, 0); g.fill(); } g.restore(); } }
  if (num !== '' && r > 26) { g.save(); g.translate(-12, 0); g.rotate(-angle); g.fillStyle = '#fff'; g.font = '700 34px Bodoni'; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.fillText(num, 0, 12); g.restore(); }
  if (shield > 0) for (const [w, f] of [[19, INK], [14, '#fff'], [7.5, main]]) { g.strokeStyle = f; g.lineWidth = w; disc(g, 0, 0, 69); g.stroke(); }
  g.restore();
}
// 尾迹：最近 tail 回合的航迹，两道白浪向后散开，中间是所属方的颜色，越远越淡
export function wake(g, cam, b, q, { view = SCREEN, team = 0, tail = 6, w = 1, alpha = 1 } = {}) {
  const from = Math.max(0, q - tail); if (q - from < .05 || alpha <= 0) return;
  const at = project(cam, view), m = Math.min(60, Math.max(6, Math.ceil((q - from) * 5))), pts = Array.from({ length: m + 1 }, (_, i) => { const p = pose(b, mix(from, q, i / m)); return at(p.x, p.y); }), r = R * cam.s * w, L = [], M = [];
  if (pts.every(p => p[0] < view.x0 - r) || pts.every(p => p[0] > view.x1 + r) || pts.every(p => p[1] < view.y0 - r) || pts.every(p => p[1] > view.y1 + r)) return;
  pts.forEach((p, i) => { const a = pts[Math.max(0, i - 1)], c = pts[Math.min(m, i + 1)], d = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1, e = r * (.5 + .6 * (1 - i / m)), nx = -(c[1] - a[1]) / d * e, ny = (c[0] - a[0]) / d * e; L.push([p[0] + nx, p[1] + ny]); M.push([p[0] - nx, p[1] - ny]); });
  // 分段画，浓淡沿航迹走，拐弯时不会错位
  g.save(); g.lineCap = 'butt'; const rgb = [1, 3, 5].map(i => parseInt(TEAM[team].tile[team].slice(i, i + 2), 16)).join();
  for (let i = 1; i <= m; i++) { const k = Math.min(1, 1.6 * i / m) * alpha; g.fillStyle = `rgba(${rgb},${.8 * k})`; poly(g, [L[i - 1], L[i], M[i], M[i - 1]]); g.fill(); g.strokeStyle = `rgba(255,255,255,${k})`; g.lineWidth = Math.max(2, r * .14); g.beginPath(); for (const Q of [L, M]) { g.moveTo(...Q[i - 1]); g.lineTo(...Q[i]); } g.stroke(); }
  g.restore();
}
// 碰撞：往外飞的火花和一圈扩散的水环，f 从 0 到 1，J 是冲量
export function burst(g, x, y, r, f, J = 300) {
  if (f <= 0 || f >= 1) return; const e = out(f), n = 12, q = r * mix(1.25, 2.1, clamp(J / 1200));
  g.save(); g.globalAlpha *= clamp((1 - f) * 2.2); g.translate(x, y); g.lineJoin = 'round';
  for (const [w, c] of [[.2, INK], [.12, '#fff']]) { disc(g, 0, 0, q * (.7 + 1.1 * e)); g.lineWidth = q * w * (1 - .6 * f); g.strokeStyle = c; g.stroke(); }
  for (let i = 0; i < n; i++) { const p = q * (.35 + .75 * e), d = p + q * .8 * (i & 1 ? .62 : 1) * (1 - .55 * e), h = q * .15 * (1 - .4 * e); g.save(); g.rotate(i * Math.PI * 2 / n + .2); poly(g, [[p, -h * .35], [d, -h], [d + h * .8, 0], [d, h], [p, h * .35]]); g.strokeStyle = INK; g.lineWidth = q * .1; g.stroke(); g.fillStyle = YEL; g.fill(); g.restore(); }
  g.restore();
}
const drive = m => ({ thrust: Number(m) / 200 || 0, boost: m === 'BOOST', shield: m === 'SHIELD' });

/* 一局的某一刻。D 是逐回合的记录 { cp, S, T, A, M, H, run }，run 是两方的竞速艇，编为 1 号，拦截艇为 2 号。返回 draw(g, cam, q, 选项)。
   under(at) 在水面之上、艇之下补画；hold = [停住的回合, 停住后经过的回合数]，停住时已发生的碰撞继续扩散到消失 */
export function race(D) {
  const list = unpack(D), N = D.cp.length, number = i => D.run.includes(i) ? 1 : 2;
  function draw(g, cam, q, { view = SCREEN, now = 0, tail = 6, glow = -1, big = 1, skip = [], hits = 1, hold = [0, 0], under } = {}) {
    const k = clamp(Math.floor(q), 0, D.S.length - 1), at = project(cam, view), r = R * cam.s * big;
    water(g, cam, { view, now }); course(g, cam, D.cp, { view }); gates(g, cam, D.cp, { view, mine: [D.S[k][D.run[0]][5] % N], foe: [D.S[k][D.run[1]][5] % N] });
    under?.(at); const show = [3, 2, 1, 0].filter(i => !skip.includes(i)); for (const i of show) wake(g, cam, list[i], q, { view, team: +(i > 1), tail, w: big });
    if (hits) for (let j = Math.max(0, k - 3); j <= Math.min(D.H.length - 1, k); j++) for (const h of D.H[j]) burst(g, ...at(h[2], h[3]), r, (q - j - h[5] + (j + h[5] <= hold[0] ? hold[1] : 0)) / 2.4, h[4]);
    for (const i of show) { const p = pose(list[i], q), [x, y] = at(p.x, p.y); if (i === glow) halo(g, x, y, r * 1.75, 1); const m = drive(list[i].M[p.k] ?? '0'); ship(g, x, y, r, { team: +(i > 1), angle: p.a, ...m, shield: m.shield || list[i].S[p.k][6] > 0, num: number(i), now: now + i * .37 }); }
    return at;
  }
  return { list, N, draw, at: (i, q) => pose(list[i], q), end: D.S.length - 1 };
}
