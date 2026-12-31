// 两局示意对局，由下面的简单程序当场推演出来，每次都一样。不取任何型号的程序，也不含任何对手的程序。
// 记录的格式见 paint.js 的 board(D) 和 race.js 的 race(D)
import { rng } from '../draw.js';
import { GATE, LONG, R, WIDE } from './race.js';

/* ---------- 涂色大战 ---------- */
export const COLS = 24, ROWS = 20, SIGHT = 20; // 视野：距离平方不超过 20
const at = (x, y) => y * COLS + x;
const HALF = [[5, 5, 5, 8], [6, 5, 7, 5], [3, 13, 6, 13], [10, 2, 10, 4], [11, 9, 11, 9], [9, 15, 10, 15], [1, 9, 2, 9]];
export function battle(seed = 50) {
  const rand = rng(seed), n = COLS * ROWS, walls = Array(n).fill(0), P = new Uint8Array(n), start = [];
  for (const [x0, y0, x1, y1] of HALF) for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) walls[at(x, y)] = walls[at(COLS - 1 - x, ROWS - 1 - y)] = 1;
  const free = n - walls.reduce((s, v) => s + v, 0), own = (v) => (v ? (v < 3 ? 0 : 1) : -1);
  const shade = (x, y, team) => team * 2 + 1 + (rng(x * 91 + y * 477 + 3)() < 0.42 ? 1 : 0);
  const towers = [[2, 3, 1], [3, 16, 2], [8, 9, 3]].flatMap(([x, y, kind]) => [{ x, y, kind, team: 0 }, { x: COLS - 1 - x, y: ROWS - 1 - y, kind, team: 1 }]);
  towers.forEach((o, i) => (o.id = i));
  const solid = (x, y) => x < 0 || y < 0 || x >= COLS || y >= ROWS || walls[at(x, y)] || towers.some((o) => o.x === x && o.y === y);
  for (const o of towers) for (let dx = -2; dx <= 2; dx++) for (let dy = -2; dy <= 2; dy++) { const x = o.x + dx, y = o.y + dy; if (dx * dx + dy * dy <= 4 && x >= 0 && y >= 0 && x < COLS && y < ROWS && !walls[at(x, y)]) P[at(x, y)] = shade(x, y, o.team); }
  start.push(...P);
  const bots = [];
  const born = (team, kind, k) => { const o = towers.filter((q) => q.team === team)[k % 2], s = team ? -1 : 1; return { id: 0, team, kind, x: o.x + s * (1 + (k % 2)), y: o.y + (k % 3) - 1, paint: 1, goal: null, wait: 0 }; };
  let next = 10;
  const KIT = [4, 4, 5, 6, 4, 6, 5];
  for (let k = 0; k < KIT.length; k++) for (const team of [0, 1]) { const b = born(team, KIT[k], k); while (solid(b.x, b.y) || bots.some((q) => q.x === b.x && q.y === b.y)) b.y += b.y > ROWS / 2 ? -1 : 1; b.id = next++; bots.push(b); }
  const share = () => { const c = [0, 0]; for (const v of P) if (v) c[own(v)] += 1; return c.map((v) => v / free); };
  const F = [], cover = [share()], dead = [];
  let end = null;
  for (let turn = 0; turn < 420 && end == null; turn++) {
    const p = [], a = [], put = (x, y, v) => { if (x < 0 || y < 0 || x >= COLS || y >= ROWS || walls[at(x, y)] || towers.some((o) => o.x === x && o.y === y)) return; if (P[at(x, y)] !== v) (P[at(x, y)] = v), p.push([at(x, y), v]); };
    for (const b of [...bots].sort((q, w) => ((q.id + turn) % 14) - ((w.id + turn) % 14))) {
      const foe = 1 - b.team, cells = [];
      for (let dx = -4; dx <= 4; dx++) for (let dy = -4; dy <= 4; dy++) { const d = dx * dx + dy * dy, x = b.x + dx, y = b.y + dy; if (d <= SIGHT && x >= 0 && y >= 0 && x < COLS && y < ROWS && !solid(x, y)) cells.push([x, y, d, own(P[at(x, y)])]); }
      const near = bots.filter((q) => q !== b && (q.x - b.x) ** 2 + (q.y - b.y) ** 2 <= SIGHT), base = towers.filter((o) => o.team === b.team).sort((q, w) => (q.x - b.x) ** 2 + (q.y - b.y) ** 2 - (w.x - b.x) ** 2 - (w.y - b.y) ** 2)[0];
      const home = (base.x - b.x) ** 2 + (base.y - b.y) ** 2;
      if (own(P[at(b.x, b.y)]) === foe) b.paint -= 0.035;
      for (const o of towers) if (o.team === foe && o.kind === 3 && (o.x - b.x) ** 2 + (o.y - b.y) ** 2 <= 9 && turn % 3 === 0) (b.paint -= 0.12), a.push([6, o.x, o.y, o.team, 3, b.id]);
      if (home <= 5) b.paint = Math.min(1, b.paint + 0.3);
      if (b.paint <= 0) { dead.push([turn + (cover.at(-1)[b.team] > cover.at(-1)[foe] ? 9 : 24), b]); bots.splice(bots.indexOf(b), 1); continue; }
      const back = b.paint < 0.22 || (b.back && b.paint < 0.9);
      b.back = back;
      // 去哪里：看得见的格子里挑最值得的一格，离同伴远一些；都没有就往没去过的方向走
      const worth = (c) => (b.kind === 4 ? (c === -1 ? 3 : 0) : b.kind === 6 ? (c === foe ? 3 : 0) : c === foe ? 2.4 : c === -1 ? 1.6 : 0);
      let best = null, top = 0.4;
      for (const [x, y, d, c] of cells) { const v = worth(c); if (!v) continue; let s = v - Math.sqrt(d) * 0.42 + rand() * 0.5; for (const q of near) if (q.team === b.team) s += Math.min(0.9, Math.hypot(q.x - x, q.y - y) * 0.16) - 0.5; if (s > top) (top = s), (best = [x, y]); }
      if (back) best = [base.x, base.y];
      if (!best) { if (!b.goal || (b.goal[0] - b.x) ** 2 + (b.goal[1] - b.y) ** 2 < 5 || turn > b.until) (b.goal = [Math.floor(rand() * COLS), Math.floor(rand() * ROWS)]), (b.until = turn + 26); best = b.goal; }
      if ((turn + b.id) % 2 === 0) {
        let step = null, low = Infinity;
        for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) { const x = b.x + dx, y = b.y + dy; if (solid(x, y) || bots.some((q) => q !== b && q.x === x && q.y === y)) continue; const c = own(P[at(x, y)]), s = Math.hypot(best[0] - x, best[1] - y) + (c === foe ? 0.5 : c === -1 ? 0.12 : 0) + (dx || dy ? 0 : 0.35) + (b.px === x && b.py === y ? 0.7 : 0) + rand() * 0.15; if (s < low) (low = s), (step = [x, y]); }
        if (step && (step[0] !== b.x || step[1] !== b.y)) ([b.px, b.py] = [b.x, b.y]), ([b.x, b.y] = step);
      } else if (!back) {
        const hits = (r) => cells.filter(([, , d]) => d <= r).sort((q, w) => q[2] - w[2]);
        if (b.kind === 4) { const c = hits(9).find((q) => q[3] === -1); if (c && b.paint > 0.05) (put(c[0], c[1], shade(c[0], c[1], b.team)), (b.paint -= 0.03), a.push([2, b.x, b.y, b.team, 4, at(c[0], c[1])])); }
        else if (b.kind === 5 && (turn + b.id) % 6 === 1) {
          let c = null, m = 2.5;
          for (const q of hits(4)) { let v = 0; for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) { const x = q[0] + dx, y = q[1] + dy; if (!solid(x, y)) { const w = own(P[at(x, y)]); v += w === foe ? 1.5 : w === -1 ? 1 : 0; } } if (v > m) (m = v), (c = q); }
          if (c) { for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) put(c[0] + dx, c[1] + dy, shade(c[0] + dx, c[1] + dy, b.team)); b.paint -= 0.13; a.push([7, b.x, b.y, b.team, 5, at(c[0], c[1])]); }
        } else if (b.kind === 6) {
          const q = near.find((w) => w.team === foe && (w.x - b.x) ** 2 + (w.y - b.y) ** 2 <= 2), c = hits(2).find((w) => w[3] === foe);
          if (q) (q.paint -= 0.2), a.push([6, b.x, b.y, b.team, 6, q.id]);
          else if (c) put(c[0], c[1], 0), a.push([2, b.x, b.y, b.team, 6, at(c[0], c[1])]);
        }
      }
    }
    while (dead.length && dead[0][0] <= turn) { const b = dead.shift()[1], o = born(b.team, b.kind, b.id); while (solid(o.x, o.y) || bots.some((q) => q.x === o.x && q.y === o.y)) o.y += o.y > ROWS / 2 ? -1 : 1; o.id = next++; bots.push(o); }
    dead.sort((q, w) => q[0] - w[0]);
    // 涂得多的一方有余力增援
    if (turn > 60 && turn % 24 === 0) { const c = cover.at(-1), team = c[0] > c[1] ? 0 : 1; if (Math.abs(c[0] - c[1]) > 0.04 && bots.filter((q) => q.team === team).length < 11) dead.unshift([turn, { team, kind: [5, 4, 6][(turn / 24) % 3], id: turn }]); }
    F.push({ p, a, u: [...towers, ...bots].map((o) => [o.id, o.x, o.y, o.team, o.kind]) });
    cover.push(share());
    const c = cover.at(-1);
    if (Math.max(...c) >= 0.7) end = c[0] > c[1] ? 0 : 1;
  }
  return { w: COLS, h: ROWS, walls, ruins: [], start, F, cover, win: end };
}

/* ---------- 双艇竞速 ---------- */
// 每回合转向不超过 18 度，速度乘 0.85，推力最多 200。第 0、1 艘是己方，第 2、3 艘是对方；0、2 冲线，1、3 拦截
const TURN = Math.PI / 10, LAPS = 3;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), hold = (x, a, b) => Math.min(b, Math.max(a, x));
export const advance = (s, aim, push) => { const a = s.a + hold(wrap(aim - s.a), -TURN, TURN), vx = s.vx + Math.cos(a) * push, vy = s.vy + Math.sin(a) * push; return { ...s, a, x: s.x + vx, y: s.y + vy, vx: vx * 0.85, vy: vy * 0.85 }; };
export const CP = [[2700, 6700], [6200, 1700], [9300, 6500], [13600, 7200], [12300, 1900]];
export function regatta({ foe = 0.92, block = 0.6 } = {}) {
  const N = CP.length, first = Math.atan2(CP[1][1] - CP[0][1], CP[1][0] - CP[0][0]), side = [-first, 0];
  let B = [0, 1, 2, 3].map((i) => { const k = [-450, 1450, 450, -1450][i], nx = -Math.sin(first), ny = Math.cos(first); return { x: CP[0][0] + nx * k, y: CP[0][1] + ny * k, vx: 0, vy: 0, a: first, next: 1, done: 0, boost: 1 }; });
  const D = { cp: CP, S: [], T: [], A: [], M: [], H: [], run: [0, 2], lap: [] };
  const note = () => D.S.push(B.map((b) => [b.x, b.y, b.vx, b.vy, b.a, b.next, 0]));
  note();
  let win = null;
  for (let turn = 0; turn < 420 && win == null; turn++) {
    const plan = B.map((b, i) => {
      const lead = i === 0 || i === 2, power = i === 2 ? foe : 1;
      let tx, ty, push = 200 * power, boost = false;
      if (lead) {
        // 照着漂移量提前修正方向；快到检查点时就转向下一个
        const c = CP[b.next % N], d = Math.hypot(c[0] - b.x, c[1] - b.y), v = Math.hypot(b.vx, b.vy), n = CP[(b.next + 1) % N];
        const early = d < v * 5 && d < 3200 ? hold(1.15 - d / 3600, 0, 0.75) : 0;
        tx = c[0] * (1 - early) + n[0] * early - b.vx * 3.1; ty = c[1] * (1 - early) + n[1] * early - b.vy * 3.1;
        const off = Math.abs(wrap(Math.atan2(ty - b.y, tx - b.x) - b.a));
        if (off > 1.6) push = 20; else if (off > 0.9) push *= 0.6;
        if (early && d < 900) push *= 0.75;
        if (b.boost && turn > 6 && d > 4200 && off < 0.1) (boost = true), (b.boost = 0), (push = 650);
      } else {
        const e = B[i === 1 ? 2 : 0], c = CP[e.next % N], q = CP[(e.next + 1) % N], far = Math.hypot(e.x - b.x, e.y - b.y), reach = Math.hypot(c[0] - e.x, c[1] - e.y);
        // 先赶到对手要去的检查点前面等着，靠近了再撞
        const w = far < 3400 ? null : reach < 2600 ? q : c;
        if (w) { tx = w[0] + (e.x - w[0]) * 0.18 - b.vx * 3; ty = w[1] + (e.y - w[1]) * 0.18 - b.vy * 3; } else { const s = hold(far / 900, 1, 5); tx = e.x + e.vx * s - b.vx * 1.4; ty = e.y + e.vy * s - b.vy * 1.4; }
        push *= block;
        if (w && Math.hypot(w[0] - b.x, w[1] - b.y) < 1500) push = 40;
      }
      return { aim: Math.atan2(ty - b.y, tx - b.x), push: Math.round(push), boost };
    });
    // 一回合分 20 小步走，相撞时交换动量，冲量至少 120
    const was = B, mid = B.map((b, i) => { const a = b.a + hold(wrap(plan[i].aim - b.a), -TURN, TURN); return { ...b, a, vx: b.vx + Math.cos(a) * plan[i].push, vy: b.vy + Math.sin(a) * plan[i].push }; });
    const lines = mid.map((b) => [[0, b.x, b.y]]), hits = [], met = new Set();
    for (let k = 1; k <= 20; k++) {
      for (const b of mid) (b.x += b.vx / 20), (b.y += b.vy / 20);
      for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) {
        const p = mid[i], q = mid[j], dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy) || 1, nx = dx / d, ny = dy / d, rel = (q.vx - p.vx) * nx + (q.vy - p.vy) * ny;
        if (d >= 2 * R || rel >= 0 || met.has(i * 4 + j)) continue;
        met.add(i * 4 + j);
        const J = Math.max(120, -rel);
        p.vx -= J * nx; p.vy -= J * ny; q.vx += J * nx; q.vy += J * ny;
        for (const m of [i, j]) lines[m].push([k / 20, mid[m].x, mid[m].y]);
        if (J > 180) hits.push([i, j, (p.x + q.x) / 2, (p.y + q.y) / 2, J, k / 20]);
      }
      for (const b of mid) { const c = CP[b.next % N]; if (Math.hypot(b.x - c[0], b.y - c[1]) < GATE) (b.next += 1), (b.done += 1); }
    }
    B = mid.map((b, i) => { lines[i].push([1, b.x, b.y]); return { ...b, x: hold(b.x, -200, LONG + 200), y: hold(b.y, -200, WIDE + 200), vx: b.vx * 0.85, vy: b.vy * 0.85, boost: was[i].boost }; });
    D.T.push(lines); D.A.push(B.map((b) => b.a)); D.M.push(plan.map((p) => (p.boost ? 'BOOST' : String(p.push)))); D.H.push(hits); note();
    D.lap.push([0, 2].map((i) => B[i].done / N));
    for (const i of [0, 2]) if (B[i].done >= LAPS * N) win = i / 2;
  }
  return { ...D, win, laps: LAPS };
}
