// 两个赛场的播放和选中。对局在 play.js 里推演，画法在 paint.js、race.js，周围的陆地和海面在 world.js
import { t as say } from '../../../../core/index.js';
import { play, ramp, sheet } from '../draw.js';
import { TEAM, YEL, mix } from './flat.js';
import { board, robot } from './paint.js';
import { LONG, WIDE, pose, race, ship } from './race.js';
import { COLS, ROWS, SIGHT, advance, battle, regatta } from './play.js';
import { BOARD, FIELD, waves, world } from './world.js';

const INK = '#16223a', TINT = '#f3f8fc', AHEAD = 6;

export default function live(root) {
  const slim = matchMedia('(max-width: 1080px)');
  const D = battle(), E = regatta(), land = board(D), sea = race(E);
  const games = {
    paint: { at: 0, end: D.F.length, speed: 5.5, on: true, pick: 14, rest: 0 },
    race: { at: 0, end: E.S.length - 1, speed: 7, on: true, pick: 0, rest: 0 },
  };
  const all = sheet(root.querySelector('.world'), () => ((back = null), run?.again()));
  const own = { paint: sheet(root.querySelector('[data-field="paint"] canvas'), () => run?.again()), race: sheet(root.querySelector('[data-field="race"] canvas'), () => run?.again()) };
  let back = null, seen = [];

  /* ---------- 涂色大战 ---------- */
  function paintBoard(g, x, y, s, t) {
    const view = { cx: x + (COLS * s) / 2, cy: y + (ROWS * s) / 2, x0: x, y0: y, x1: x + COLS * s, y1: y + ROWS * s }, cam = { x: (COLS - 1) / 2, y: (ROWS - 1) / 2, s };
    const q = land.draw(g, cam, games.paint.at, { view, big: 1.3, base: 1.05, calm: 2, fade: 1.6, fx: 2 });
    const me = q.all.find((o) => o.id === games.paint.pick) ?? q.all.find((o) => o.kind > 3 && o.team === 0);
    seen = q.all.filter((o) => o.kind > 3).map((o) => { const [px, py] = q.at(o.x, o.y); return { id: o.id, x: px, y: py }; });
    if (!me) return;
    games.paint.pick = me.id;
    // 视野：看得见的格子描一圈
    const cx = Math.round(me.x), cy = Math.round(me.y), inside = (i, j) => (i - cx) ** 2 + (j - cy) ** 2 <= SIGHT && i >= 0 && j >= 0 && i < COLS && j < ROWS;
    g.save();
    g.globalAlpha = ramp(t, 1.4, 2);
    g.beginPath();
    for (let i = cx - 4; i <= cx + 4; i++) for (let j = cy - 4; j <= cy + 4; j++) {
      if (!inside(i, j)) continue;
      const [a, b] = q.at(i - 0.5, j - 0.5);
      if (!inside(i - 1, j)) (g.moveTo(a, b), g.lineTo(a, b + s));
      if (!inside(i + 1, j)) (g.moveTo(a + s, b), g.lineTo(a + s, b + s));
      if (!inside(i, j - 1)) (g.moveTo(a, b), g.lineTo(a + s, b));
      if (!inside(i, j + 1)) (g.moveTo(a, b + s), g.lineTo(a + s, b + s));
    }
    g.lineCap = 'square';
    for (const [w, c] of [[6, INK], [3.4, YEL]]) { g.lineWidth = w; g.strokeStyle = c; g.stroke(); }
    const [a, b] = q.at(me.x, me.y);
    ring(g, a, b, s * 0.98);
    const [, high] = q.at(0, cy - 4.5);
    tag(g, say('task.arena.sight'), Math.min(x + COLS * s - 60, Math.max(x + 60, q.at(cx, 0)[0])), high < y + 30 ? q.at(0, cy + 4.5)[1] + 15 : high - 15);
    g.restore();
  }

  /* ---------- 双艇竞速 ---------- */
  function paintRace(g, x, y, s, t) {
    const view = { cx: x + (LONG * s) / 2, cy: y + (WIDE * s) / 2, x0: x, y0: y, x1: x + LONG * s, y1: y + WIDE * s }, cam = { x: LONG / 2, y: WIDE / 2, s }, q = Math.min(games.race.at, games.race.end - 0.001), big = 1.55;
    const i = games.race.pick, k = Math.floor(q), u = q - k, a = E.S[k][i], b = E.S[k + 1][i], me = pose(sea.list[i], q);
    const now = { x: me.x, y: me.y, a: me.a, vx: mix(a[2], b[2], u), vy: mix(a[3], b[3], u) };
    g.save();
    g.beginPath();
    g.rect(view.x0, view.y0, view.x1 - view.x0, view.y1 - view.y0);
    g.clip();
    const at = sea.draw(g, cam, q, { view, now: t, tail: 7, big, under: (at) => {
      // 能开到的范围：满推力、每回合左右各转到头，六个回合一圈一圈往外推
      const ways = Array.from({ length: 13 }, (_, j) => { let o = now; const list = [o]; for (let n = 0; n < AHEAD; n++) list.push((o = advance(o, o.a + ((j - 6) / 6) * (Math.PI / 10), 200))); return list.map((p) => at(p.x, p.y)); });
      g.save();
      g.globalAlpha = ramp(t, 1.6, 2.2);
      g.beginPath();
      for (const p of ways[0]) g.lineTo(...p);
      for (const w of ways) g.lineTo(...w.at(-1));
      for (const p of [...ways.at(-1)].reverse()) g.lineTo(...p);
      g.closePath();
      for (const c of ['rgba(255,255,255,.55)', 'rgba(255,222,87,.72)']) (g.fillStyle = c), g.fill();
      g.lineWidth = 1.6;
      g.strokeStyle = INK;
      g.stroke();
      g.lineWidth = 1;
      g.globalAlpha *= 0.55;
      for (let n = 2; n < AHEAD; n++) { g.beginPath(); for (const w of ways) g.lineTo(...w[n]); g.stroke(); }
      g.restore();
    } });
    // 松开推力后靠惯性漂到哪里
    let o = now;
    for (let n = 0; n < AHEAD; n++) o = advance(o, o.a, 0);
    const [gx, gy] = at(o.x, o.y), [px, py] = at(me.x, me.y), r = 400 * s * big;
    if (Math.hypot(gx - px, gy - py) > r * 1.3) {
      g.setLineDash([4, 4]);
      g.lineWidth = 1.8;
      g.strokeStyle = TEAM[+(i > 1)].main;
      g.beginPath();
      g.moveTo(px, py);
      g.lineTo(gx, gy);
      g.stroke();
      g.setLineDash([]);
      ship(g, gx, gy, r, { team: +(i > 1), angle: me.a, ghost: 1, alpha: ramp(t, 1.6, 2.2) });
      if (Math.hypot(gx - px, gy - py) > r * 2.2) tag(g, say('task.arena.drift'), Math.min(view.x1 - 50, Math.max(view.x0 + 50, gx)), Math.max(view.y0 + 16, gy - r * 1.9));
    }
    ring(g, px, py, r * 1.5);
    g.restore();
    g.lineWidth = 3;
    g.strokeStyle = INK;
    g.strokeRect(view.x0 - 1.5, view.y0 - 1.5, view.x1 - view.x0 + 3, view.y1 - view.y0 + 3);
    boats = [0, 1, 2, 3].map((j) => { const p = pose(sea.list[j], q), [bx, by] = at(p.x, p.y); return { id: j, x: bx, y: by }; });
  }
  let boats = [];

  /* ---------- 逐帧 ---------- */
  const run = play(root, (t, dt) => {
    for (const [name, o] of Object.entries(games)) {
      if (o.on) {
        if (o.at >= o.end) { o.rest += dt; if (o.rest > 3.2) (o.at = 0), (o.rest = 0); } else o.at = Math.min(o.end, o.at + dt * o.speed * ramp(t, 0.9, 1.6, (x) => x));
      }
      read(name, o);
    }
    if (slim.matches) {
      for (const [name, c] of Object.entries(own)) {
        if (!c.w) continue;
        const { g, dpr } = c, m = 5, k = (c.w - 2 * m) / (name === 'paint' ? COLS : LONG);
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        g.clearRect(0, 0, c.w, c.h);
        (name === 'paint' ? paintBoard : paintRace)(g, m, m, k, t);
      }
      return;
    }
    if (!all.w) return;
    const { g, w, h, dpr } = all, k = Math.min(w, 1600) / 1440;
    if (!back) {
      back = Object.assign(document.createElement('canvas'), { width: Math.round(w * dpr), height: Math.round(h * dpr) });
      const b = back.getContext('2d');
      b.scale(dpr, dpr);
      world(b, w, h, k, TINT);
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(back, 0, 0);
    g.setTransform(dpr * k, 0, 0, dpr * k, dpr * (w / 2 - 720 * k), 0);
    waves(g, t, 720 + w / k / 2, h / k);
    paintRace(g, FIELD.x, FIELD.y, FIELD.s, t);
    paintBoard(g, BOARD.x, BOARD.y, BOARD.s, t);
    // 左下角的三种机器人，轮流动一下
    [4, 5, 6].forEach((kind, i) => robot(g, 112 + i * 104, 930, 66, { kind, team: 0, angle: 0.12 * Math.sin(t * 0.6 + i), kick: Math.max(0, Math.sin(t * 1.4 - i * 1.3)) ** 6, k: ramp(t, 0.9 + i * 0.12, 1.4 + i * 0.12) }));
  }, { still: 60 });

  /* ---------- 读数和控制 ---------- */
  const ui = Object.fromEntries(['paint', 'race'].map((k) => { const el = root.querySelector(`[data-bar="${k}"]`); return [k, { el, play: el.querySelector('button'), slide: el.querySelector('input') }]; }));
  const score = root.querySelector('[data-cover]'), laps = root.querySelector('[data-laps]');
  function read(name, o) {
    const { slide } = ui[name], v = ((o.at / o.end) * 1000).toFixed(0);
    if (slide.value !== v && document.activeElement !== slide) slide.value = v;
    slide.style.setProperty('--at', o.at / o.end);
    const k = Math.floor(o.at);
    if (o.shown === k) return;
    o.shown = k;
    if (name === 'paint') {
      const c = D.cover[Math.min(k, D.cover.length - 1)];
      score.style.setProperty('--a', c[0]);
      score.style.setProperty('--b', c[1]);
      c.forEach((x, i) => (score.querySelector(`[data-n="${i}"]`).textContent = `${Math.round(x * 100)}%`));
      score.classList.toggle('is-won', k >= o.end);
    } else {
      const c = E.lap[Math.max(0, Math.min(k, E.lap.length) - 1)];
      c.forEach((x, i) => { const el = laps.querySelector(`[data-n="${i}"]`); el.style.setProperty('--v', k ? x / E.laps : 0); el.querySelector('b').textContent = say('task.arena.lap', { n: Math.min(E.laps, Math.floor(k ? x : 0) + 1) }); });
      laps.classList.toggle('is-won', k >= o.end);
    }
  }
  for (const [name, { el, play: b, slide }] of Object.entries(ui)) {
    const o = games[name];
    const paint = () => { b.setAttribute('aria-label', say(`task.arena.${o.on ? 'pause' : 'play'}`)); el.classList.toggle('is-on', o.on); };
    if (run.calm) (o.on = false), (o.at = o.end * 0.42);
    paint();
    b.addEventListener('click', () => { o.on = !o.on; if (o.on && o.at >= o.end) o.at = 0; paint(); run.go(games.paint.on || games.race.on); });
    slide.addEventListener('input', () => { o.at = (slide.value / 1000) * o.end; o.rest = 0; run.again(); });
    slide.addEventListener('change', () => slide.blur());
  }
  run.again();

  // 点一个机器人看它的视野，点一艘艇看它的走势
  const find = (e) => {
    if (e.target.closest('button, input, a')) return null;
    const canvas = slim.matches ? e.target.closest('canvas') : all.g.canvas;
    if (!canvas) return null;
    const r = canvas.getBoundingClientRect(), k = slim.matches ? 1 : Math.min(r.width, 1600) / 1440, x = (e.clientX - r.left - (slim.matches ? 0 : r.width / 2)) / k + (slim.matches ? 0 : 720), y = (e.clientY - r.top) / k;
    const only = slim.matches && canvas.closest('[data-field]')?.dataset.field;
    for (const [name, list] of [['paint', seen], ['race', boats]]) {
      if (only && only !== name) continue;
      const near = list.map((o) => ({ ...o, d: Math.hypot(o.x - x, o.y - y) })).sort((a, b) => a.d - b.d)[0];
      if (near && near.d < 24) return [name, near.id];
    }
    return null;
  };
  root.addEventListener('pointermove', (e) => e.pointerType === 'mouse' && root.classList.toggle('can-pick', !!find(e)));
  root.addEventListener('click', (e) => { const f = find(e); if (f) (games[f[0]].pick = f[1]), run.again(); });
}

const ring = (g, x, y, r) => { for (const [w, c] of [[6.5, INK], [3.6, YEL]]) { g.lineWidth = w; g.strokeStyle = c; g.beginPath(); g.arc(x, y, r, 0, 7); g.stroke(); } };
function tag(g, text, x, y) {
  g.font = '600 14px Bodoni, Song, SimSun, serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const w = g.measureText(text).width + 16;
  g.fillStyle = INK;
  g.fillRect(x - w / 2, y - 11, w, 22);
  g.fillStyle = '#fff';
  g.fillText(text, x, y + 0.5);
}
