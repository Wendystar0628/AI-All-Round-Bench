// 涂色大战：俯视地图、机器人、塔和颜料动作
import { INK, YEL, TEAM, SCREEN, clamp, smooth, ease, out, mix, turn, project, round, disc } from './flat.js';
export const PAINT = ['#F3EBD8', ...TEAM[0].tile, ...TEAM[1].tile];   // 未涂色，本方主副色，对手主副色
export const GROUND = ['#FBF7EC', '#F1EAD8'], WALL = ['#5F7199', '#43547D'], RUIN = '#AEBAD3', GOLD = ['#FFC83A', '#B97A00'];

const octagon = (g, r) => { g.beginPath(); for (let i = 0; i < 8; i++) { const a = (i + .5) * Math.PI / 4; g.lineTo(r * Math.cos(a) / Math.cos(Math.PI / 8), r * Math.sin(a) / Math.cos(Math.PI / 8)); } g.closePath(); };
const drop = (g, q) => { g.beginPath(); g.moveTo(0, -.5 * q); g.bezierCurveTo(.12 * q, -.24 * q, .34 * q, -.06 * q, .34 * q, .16 * q); g.arc(0, .16 * q, .34 * q, 0, Math.PI); g.bezierCurveTo(-.34 * q, -.06 * q, -.12 * q, -.24 * q, 0, -.5 * q); g.closePath(); };
// 白边、墨线、再上色
const part = (g, fill, line = 3.5) => { g.fillStyle = fill; g.fill(); g.lineWidth = line; g.strokeStyle = INK; g.stroke(); };

/* 机器人。x, y 是中心，size 是身体边长，angle 是朝向（0 朝右）。kind：4 士兵 背颜料罐，侧持喷枪；5 泼墨兵 宽身，正中一门粗炮；6 清洁兵 前推宽滚筒。
   kick 是动作的力度：炮管后坐，滚筒前送 */
export function robot(g, x, y, size, { team = 0, kind = 4, angle = 0, k = 1, alpha = 1, kick = 0 } = {}) {
  if (alpha <= 0 || k <= 0) return;
  const { main, soft } = TEAM[team], s = size / 100;
  g.save(); g.globalAlpha *= alpha; g.translate(x, y); g.scale(k, k);
  const wide = kind === 5 ? 56 : kind === 6 ? 40 : 46;
  g.fillStyle = 'rgba(13,23,47,.26)'; g.save(); g.translate(5 * s, 9 * s); g.rotate(angle); round(g, -46 * s, -wide * s, 92 * s, 2 * wide * s, 24 * s); g.fill(); g.restore();
  g.rotate(angle); g.scale(s, s); g.lineJoin = 'round';
  if (kind === 5) { for (const q of [-1, 1]) { disc(g, -44, 27 * q, 23); part(g, '#fff'); disc(g, -44, 27 * q, 16); g.fillStyle = main; g.fill(); } }
  else if (kind === 4) { round(g, -68, -36, 32, 72, 13); part(g, '#fff'); round(g, -63, -30, 22, 60, 9); g.fillStyle = main; g.fill(); g.fillStyle = soft; g.fillRect(-63, -14, 22, 8); g.fillRect(-63, 8, 22, 8); }
  else { const f = 5 * kick; g.lineWidth = 15; g.strokeStyle = INK; const arms = () => { g.beginPath(); for (const q of [-1, 1]) { g.moveTo(8, 34 * q); g.lineTo(62 + f, 46 * q); } g.stroke(); }; arms(); g.lineWidth = 8; g.strokeStyle = '#fff'; arms();
    round(g, 48 + f, -66, 30, 132, 13); part(g, main, 4); g.fillStyle = '#fff'; for (let i = -2; i <= 2; i++) g.fillRect(51.5 + f, i * 24 - 5, 23, 10); }
  if (kind === 4) { round(g, 24 - 5 * kick, 25, 42, 20, 7); part(g, '#fff'); round(g, 60 - 5 * kick, 21, 17, 28, 6); part(g, main); }
  round(g, -46, -wide, 92, 2 * wide, 25); part(g, '#fff', 4); round(g, -37, -wide + 9, 74, 2 * wide - 18, 17); g.fillStyle = main; g.fill();
  // 面罩和眼睛
  const eye = kind === 5 ? 36 : 13.5; round(g, 12, kind === 5 ? -49 : -31, 23, kind === 5 ? 98 : 62, 10); g.fillStyle = '#fff'; g.fill();
  g.fillStyle = INK; for (const q of [-1, 1]) { g.beginPath(); g.ellipse(24, eye * q, 5.4, 8, 0, 0, 7); g.fill(); }
  if (kind === 5) { const b = -9 * kick; round(g, -22 + b, -21, 92, 42, 12); part(g, '#fff', 4); round(g, -14 + b, -13, 60, 26, 7); g.fillStyle = soft; g.fill(); round(g, 58 + b, -27, 21, 54, 7); part(g, main, 4); }
  else if (kind === 4) { g.strokeStyle = '#fff'; g.lineWidth = 7; g.lineCap = 'round'; g.beginPath(); g.moveTo(-14, 6); g.lineTo(-14, -20); g.stroke(); disc(g, -14, -22, 10); part(g, soft, 3); }
  else { disc(g, -13, 0, 15); g.fillStyle = soft; g.fill(); g.lineWidth = 5; g.strokeStyle = '#fff'; g.stroke(); }
  g.restore();
}
/* 塔，size 是底座宽。kind：1 颜料塔 一滴颜料；2 产钱塔 一枚金币；3 防御塔 双管炮台，炮口随 angle 转 */
export function tower(g, x, y, size, { team = 0, kind = 1, angle = 0, k = 1, alpha = 1, kick = 0 } = {}) {
  if (alpha <= 0 || k <= 0) return;
  const { main, soft } = TEAM[team], r = size / 2, line = Math.max(1.5, r * .06), e = out(k);
  g.save(); g.globalAlpha *= alpha; g.translate(x, y); g.scale(e, e); g.lineJoin = 'round';
  g.save(); g.translate(r * .1, r * .17); octagon(g, r); g.fillStyle = 'rgba(13,23,47,.28)'; g.fill(); g.restore();
  octagon(g, r); part(g, '#fff', line); octagon(g, r * .85); g.fillStyle = main; g.fill();
  if (kind === 1) { octagon(g, r * .62); g.fillStyle = '#fff'; g.fill(); drop(g, r * 1.04); g.fillStyle = main; g.fill(); g.fillStyle = soft; g.beginPath(); g.ellipse(-r * .14, r * .18, r * .07, r * .14, .5, 0, 7); g.fill(); }
  else if (kind === 2) { disc(g, 0, 0, r * .62); part(g, GOLD[0], line); disc(g, 0, 0, r * .43); g.lineWidth = r * .08; g.strokeStyle = GOLD[1]; g.stroke(); round(g, -r * .08, -r * .25, r * .16, r * .5, r * .05); g.fillStyle = GOLD[1]; g.fill(); }
  else { g.rotate(angle); const b = -r * .12 * kick; for (const q of [-1, 1]) { round(g, r * .2 + b, r * (.23 * q - .13), r * .92, r * .26, r * .06); part(g, '#fff', line); round(g, r * .92 + b, r * (.23 * q - .17), r * .24, r * .34, r * .06); part(g, soft, line); }
    disc(g, 0, 0, r * .56); part(g, '#fff', line); round(g, r * .1, -r * .32, r * .26, r * .64, r * .11); g.fillStyle = INK; g.fill(); g.fillStyle = soft; for (const q of [-1, 1]) { disc(g, r * .24, r * .15 * q, r * .075); g.fill(); } }
  g.restore();
}
// 一滴颜料，朝 angle 飞
export const blob = (g, x, y, r, team, angle = 0) => { g.save(); g.translate(x, y); g.rotate(angle); g.beginPath(); g.moveTo(r, 0); g.bezierCurveTo(r, r * 1.1, -r * .8, r * .95, -r * 2, 0); g.bezierCurveTo(-r * .8, -r * .95, r, -r * 1.1, r, 0); g.closePath(); g.lineWidth = Math.max(2.5, r * .5); g.strokeStyle = '#fff'; g.stroke(); g.fillStyle = TEAM[team].main; g.fill(); g.restore(); };
// 溅开的一摊，u 从 0 到 1
export const splat = (g, x, y, r, team, u, seed = 0) => { if (u <= 0 || u >= 1) return; const e = out(u); g.save(); g.globalAlpha *= clamp((1 - u) * 2); g.translate(x, y); g.rotate(seed); g.fillStyle = TEAM[team].main; g.strokeStyle = '#fff'; g.lineWidth = Math.max(2, r * .1); for (const stroke of [1, 0]) for (let i = 0; i < 9; i++) { const a = i * Math.PI * 2 / 9, d = r * (.35 + .75 * e) * (i % 3 ? .82 : 1.1), q = r * (i % 2 ? .13 : .2) * (1.15 - .5 * e); disc(g, d * Math.cos(a), d * Math.sin(a), q); stroke ? g.stroke() : g.fill(); } g.restore(); };

/* 一局。D 是逐回合的记录 { w, h, walls, ruins, start, F: [{ p: 变色, u: 单位, a: 动作 }] }，r 是回合，可以是小数。
   整数回合的位置和颜色与记录一致，回合之间补出移动、转身和喷出的颜料。地图朝上为 y 增大 */
export function board(D) {
  const { w, h } = D, n = w * h, end = D.F.length, Y = y => h - 1 - y, X = x => x, wall = (x, y) => x < 0 || y < 0 || x >= w || y >= h || !!D.walls[y * w + x];
  // 每个单位逐回合的位置、动作方向和面朝的方向
  const live = new Map();
  D.F.forEach(({ u, a }, k) => {
    const spot = new Map(u.map(q => [q[1] * w + q[2], q[0]]));
    for (const [id, x, y, team, kind] of u) {
      let o = live.get(id); if (!o) live.set(id, o = { id, team, kind, from: k, at: [], go: [], act: [], face: [] });
      const i = k - o.from, last = o.at[i - 1]; o.at[i] = [X(x), Y(y)]; o.go[i] = last && (last[0] !== o.at[i][0] || last[1] !== o.at[i][1]) ? Math.atan2(o.at[i][1] - last[1], o.at[i][0] - last[0]) : null; o.act[i] = null;
    }
    for (const q of a) {
      const o = live.get(spot.get(q[1] * w + q[2])); if (!o) continue; const i = k - o.from, [x, y] = o.at[i];
      const to = aim(q, k); if (to && (to[0] !== x || to[1] !== y)) o.act[i] = Math.atan2(to[1] - y, to[0] - x);
    }
    for (const [id] of u) { const o = live.get(id), i = k - o.from; o.face[i] = o.act[i] ?? o.go[i] ?? o.face[i - 1] ?? Math.atan2((h - 1) / 2 - o.at[i][1], (w - 1) / 2 - o.at[i][0]); }
  });
  function aim([kind, , , , , ...to], k) {
    if (kind === 2 || kind === 3 || kind === 7) return [X(to[0] % w), Y(to[0] / w | 0)];
    for (const id of to) { const o = live.get(id); if (!o) continue; const p = o.at[Math.min(k - o.from, o.at.length - 1)] ?? o.at.at(-1); if (p) return p; }
    return null;
  }
  // 回合 r 时一个单位的位置和朝向。born、gone 是刚出现和刚阵亡的程度
  function pose(o, r) {
    r = Math.max(1, r); const last = Math.floor(r), f = r - last, i = last - 1 - o.from, m = o.at.length - 1;
    if (i < -1 || i > m || i === -1 && f <= 0) return null;
    if (i === -1) return { ...o, x: o.at[0][0], y: o.at[0][1], angle: o.face[0], k: clamp(f * 2), acting: 0 };
    const p = o.at[i]; if (i === m) { const gone = last < end ? f : 0; return gone > .6 ? null : { ...o, x: p[0], y: p[1], angle: o.face[i], k: 1 - gone / .6, acting: 0 }; }
    const q = o.at[i + 1], go = o.go[i + 1], act = o.act[i + 1], s = smooth(f * 1.25); let a = o.face[i];
    if (go !== null) a = turn(a, go, smooth(f / .4)); if (act !== null) a = turn(a, act, smooth((f - .4) / .35));
    return { ...o, x: mix(p[0], q[0], s), y: mix(p[1], q[1], s), angle: a + (go !== null ? .1 * Math.sin(f * 2 * Math.PI) : 0), k: 1, acting: act !== null ? Math.sin(Math.PI * clamp((f - .5) / .5)) : 0 };
  }
  /* 连续播放时用：位置、朝向和动作在前后 calm 个回合里取平均，来回换格时不抖动。刚出现的用一个回合长出，刚阵亡的用 calm 个回合缩去 */
  function glide(o, r, calm) {
    const u = Math.max(1, r) - 1 - o.from, m = o.at.length - 1; if (u <= -1 || u >= m + calm) return null;
    let X = 0, Y = 0, x = 0, y = 0, act = 0, all = 0;
    for (let k = Math.max(0, Math.ceil(u - calm)); k <= Math.min(m, u + calm); k++) { const w = 1 - Math.abs(k - u) / calm; X += w * o.at[k][0]; Y += w * o.at[k][1]; x += w * Math.cos(o.face[k]); y += w * Math.sin(o.face[k]); act += o.act[k] === null ? 0 : w; all += w; }
    if (!all) return null;
    return { ...o, x: X / all, y: Y / all, angle: Math.atan2(y, x), k: u < 0 ? u + 1 : u > m ? 1 - (u - m) / calm : 1, acting: act / all };
  }
  const P = new Uint8Array(n), was = new Uint8Array(n), when = new Float32Array(n); let cursor = -1;
  // 地砖推进到第 last 回合，回退时从头再来
  function advance(last) {
    if (cursor < 0 || last < cursor) { P.set(D.start); was.set(D.start); when.fill(-999); cursor = 0; }
    while (cursor < last) for (const [i, v] of D.F[cursor++].p) if (P[i] !== v) { was[i] = P[i]; when[i] = cursor; P[i] = v; }
  }
  const units = (r, calm = 0) => { r = clamp(r, 0, end); const list = []; for (const o of live.values()) { const q = calm ? glide(o, r, calm) : pose(o, r); if (q) list.push(q); } return list; };
  /* fade 是一块地砖换色用几个回合，fx 是颜料动作持续几个回合（0 不画），big 是机器人放大多少，base 是塔放大多少，calm 见 glide。rest 是停住以后又过了几个回合，换色和颜料继续走完 */
  function draw(g, cam, r, { view = SCREEN, fade = 1.2, fx = 1.6, big = 1, base = big, calm = 0, rest = 0, frame = 1 } = {}) {
    r = clamp(r, 0, end); advance(Math.floor(r));
    const s = cam.s, at = project(cam, view), [ox, oy] = at(-.5, -.5), px = i => Math.round(ox + i * s), py = j => Math.round(oy + j * s);
    const x0 = clamp(Math.floor((view.x0 - ox) / s), 0, w), x1 = clamp(Math.ceil((view.x1 - ox) / s), 0, w), y0 = clamp(Math.floor((view.y0 - oy) / s), 0, h), y1 = clamp(Math.ceil((view.y1 - oy) / s), 0, h);
    if (frame) { const o = Math.max(8, s * .32); g.fillStyle = 'rgba(13,23,47,.24)'; g.fillRect(px(0) + o, py(0) + o, px(w) - px(0), py(h) - py(0)); }
    for (let j = y0; j < y1; j++) for (let x = x0; x < x1; x++) {
      const y = h - 1 - j, i = y * w + x, L = px(x), T = py(j), W = px(x + 1) - L, H = py(j + 1) - T;
      if (D.walls[i]) { g.fillStyle = WALL[0]; g.fillRect(L, T, W, H); if (!wall(x, y - 1)) { g.fillStyle = WALL[1]; g.fillRect(L, T + H - s * .26, W, s * .26); } if (!wall(x, y + 1)) { g.fillStyle = '#93A4C9'; g.fillRect(L, T, W, s * .1); } continue; }
      const color = v => v ? PAINT[v] : GROUND[(x >> 1) + (j >> 1) & 1], k = ease((r + rest - when[i]) / fade + .12);
      if (k >= 1) { g.fillStyle = color(P[i]); g.fillRect(L, T, W, H); continue; }
      // 换色：旧色垫底，新色从格子中间铺开，前沿一道白
      g.fillStyle = color(was[i]); g.fillRect(L, T, W, H); const m = (1 - k) * s / 2, e = s * .09 * (1 - k); g.fillStyle = '#fff'; g.fillRect(L + m - e, T + m - e, W - 2 * m + 2 * e, H - 2 * m + 2 * e); g.fillStyle = color(P[i]); g.fillRect(L + m, T + m, W - 2 * m, H - 2 * m);
    }
    g.strokeStyle = 'rgba(255,255,255,.42)'; g.lineWidth = Math.max(1, s * .035); g.beginPath(); for (let x = x0; x <= x1; x++) { g.moveTo(px(x), py(y0)); g.lineTo(px(x), py(y1)); } for (let j = y0; j <= y1; j++) { g.moveTo(px(x0), py(j)); g.lineTo(px(x1), py(j)); } g.stroke();
    if (frame) { const m = Math.min(7, Math.max(3, s * .14)); g.lineWidth = m; g.strokeStyle = INK; g.strokeRect(px(0) - m / 2, py(0) - m / 2, px(w) - px(0) + m, py(h) - py(0) + m); }
    const all = units(r, calm), seen = (x, y, q = 2) => x > (view.x0 - ox) / s - q && x < (view.x1 - ox) / s + q && y > (view.y0 - oy) / s - q && y < (view.y1 - oy) / s + q, held = new Set(all.filter(o => o.kind < 4).map(o => o.y * w + o.x));
    for (const [x, y] of D.ruins) if (!held.has(Y(y) * w + x) && seen(x, Y(y))) { g.save(); g.translate(...at(x, Y(y))); octagon(g, s * .5); g.fillStyle = RUIN; g.fill(); octagon(g, s * .24); g.fillStyle = GROUND[0]; g.fill(); g.restore(); }
    const shots = []; if (fx) for (let k = Math.max(0, Math.ceil(r + rest - fx - 1e-6)); k < Math.min(end, r); k++) for (const q of D.F[k].a) { const u = (r + rest - k) / fx, to = aim(q, k); if (u < 1 && to && seen(q[1], Y(q[2]), 4)) shots.push([q, u, to]); }
    // 清洁：滚筒前方扫出一道浅色弧
    for (const [q, u, to] of shots) if (q[4] === 6) { const a = Math.atan2(to[1] - Y(q[2]), to[0] - q[1]), [x, y] = at(q[1], Y(q[2])), v = clamp(u * 1.6); if (v >= 1) continue; g.save(); g.globalAlpha *= 1 - v; g.lineCap = 'round'; for (const [c, t] of [[TEAM[q[3]].main, .3], ['#fff', .17]]) { g.strokeStyle = c; g.lineWidth = s * t; g.beginPath(); g.arc(x, y, s * 1.25, a - 1.1, a - 1.1 + 2.2 * out(v)); g.stroke(); } g.restore(); }
    for (const o of all) if (o.kind < 4 && seen(o.x, o.y)) tower(g, ...at(o.x, o.y), s * 1.5 * base, { ...o, kick: o.acting });
    for (const o of all) if (o.kind > 3 && seen(o.x, o.y)) robot(g, ...at(o.x, o.y), s * (o.kind === 5 ? .98 : .94) * big, { ...o, kick: o.acting });
    // 喷涂和攻击是一串颜料滴，泼墨是一大团，落点溅开
    if (shots.length) { g.save(); for (const [q, u, to] of shots) {
      const [kind, x, y, team, who] = q; if (who === 6) continue;
      const a = Math.atan2(to[1] - Y(y), to[0] - x), lift = who < 4 ? .95 : .8, L = Math.hypot(to[0] - x, to[1] - Y(y)), p = at(x + Math.cos(a) * Math.min(lift, L), Y(y) + Math.sin(a) * Math.min(lift, L)), e = at(...to), fly = .5;
      if (kind === 7) { if (u < fly && L > .6) { const f = u / fly; blob(g, mix(p[0], e[0], f), mix(p[1], e[1], f), s * (.26 + .14 * Math.sin(Math.PI * f)), team, a); } const v = clamp((u - fly * .9) / (1 - fly * .9)); if (v > 0 && v < 1) { g.save(); g.globalAlpha *= 1 - v; disc(g, ...e, s * 2.05 * out(v)); g.lineWidth = s * .16; g.strokeStyle = '#fff'; g.stroke(); g.lineWidth = s * .08; g.strokeStyle = TEAM[team].main; g.stroke(); g.restore(); splat(g, ...e, s * 1.1, team, v, x); } }
      else { if (u < fly * 1.4 && L > .6) for (let i = 0; i < 3; i++) { const f = u / fly - i * .2; if (f > 0 && f < 1) blob(g, mix(p[0], e[0], f), mix(p[1], e[1], f), s * (.15 - .025 * i) * (kind === 6 ? 1.15 : .9), team, a); } if (kind === 6 || kind === 2) splat(g, ...e, s * (kind === 6 ? .62 : .4), team, (u - fly) / (1 - fly), x + y); }
    } g.restore(); }
    return { at, all };
  }
  return { w, h, end, X, Y, units, draw };
}
