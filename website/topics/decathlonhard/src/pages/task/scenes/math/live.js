// 依赖塔的画法和操作。指向一块，它依赖的全部亮起来；点一块把它抽掉，压在上面的都不成立
import { t as say } from '../../../../core/index.js';
import { clamp, inOut, out, play, ramp, rng, sheet } from '../draw.js';
import { reduced } from '../../../../motion.js';
import { TOWER, bricks, goal, links, tone, under } from './tower.js';
import { paving } from './tiles.js';

const INK = '#16223a', RED = '#c8365a', TOP = goal.l;

export default function live(root) {
  const stage = root.querySelector('.tower'), slim = matchMedia('(max-width: 1080px)');
  const back = root.querySelector('.tiles'), front = sheet(stage, () => run?.again()), floor = sheet(back, () => run?.again());
  const count = root.querySelector('[data-count]'), reset = root.querySelector('[data-reset]');
  // 每一块：v 通过检验的程度，dim 退到后面的程度，at 是第几秒变
  const own = bricks.map((b) => ({ v: 0, dim: 0, want: 1, at: 0.7 + b.l * 0.13 }));
  let gone = null, hot = null, now = 0;

  const far = paving({ cx: 940, cy: 420, r: 1120, sway: 0.3, pace: 0.014, least: 16, box: [-300, -40, 1740, 1000] });
  const near = paving({ cx: 420, cy: 760, r: 2300, sway: 0.16, pace: -0.01, least: 80, box: [-300, -40, 1740, 1000] });
  let tick = 0;
  function tiles(t) {
    const { g, w, h, dpr } = floor;
    if (!w || (tick++ % 2 && !run?.calm)) return;
    const k = slim.matches ? 0.7 : Math.min(w, 1600) / 1440;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, floor.g.canvas.width, floor.g.canvas.height);
    g.setTransform(dpr * k, 0, 0, dpr * k, dpr * (w / 2 - 720 * k), 0);
    const a = new Path2D(far(t)), b = new Path2D(near(t));
    g.lineJoin = 'round';
    g.fillStyle = '#dfe9fa';
    g.fill(a);
    g.strokeStyle = '#fafcff';
    g.lineWidth = 2;
    g.stroke(a);
    g.fillStyle = 'rgba(255,255,255,.34)';
    g.fill(b);
    g.strokeStyle = '#bfd0f0';
    g.lineWidth = 1.4;
    g.stroke(b);
  }

  /* ---------- 塔 ---------- */
  const zoom = () => (slim.matches ? { k: Math.min(front.w / 590, 1.15), x: TOWER.cx, y: 52 } : { k: Math.min(front.w, 1600) / 1440, x: 720, y: 0 });
  const curve = (g, s) => { const m = (s.y1 + s.y2) / 2; g.moveTo(s.x1, s.y1); g.bezierCurveTo(s.x1, m, s.x2, m, s.x2, s.y2); };
  // 塔底下的数学库：几排很密的小块，和从塔底散开的细线
  const rand = rng(7), LIB = [0, 1, 2, 3].map((r) => ({ y: 938 + r * 15, list: Array.from({ length: 330 }, (_, i) => ({ x: -900 + i * 10 + (r % 2) * 5, w: 6 + (rand() * 3), k: rand() })) }));
  const roots = bricks.filter((b) => !b.l).flatMap((b, i) => Array.from({ length: 11 }, (_, k) => { const u = (k + 0.5) / 11, x1 = b.x + b.w * (0.08 + 0.84 * u); return { x1, y1: b.y + b.h, x2: x1 + (x1 - TOWER.cx) * 0.55 + (u - 0.5) * 190 + ((k * 7 + i * 5) % 9 - 4) * 12, y2: 938 }; }));

  function draw(t) {
    const { g, w, dpr } = front, z = zoom();
    if (!w) return;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, g.canvas.width, g.canvas.height);
    g.setTransform(dpr * z.k, 0, 0, dpr * z.k, dpr * (w / 2 - z.x * z.k), -z.y * z.k * dpr);
    const open = ramp(t, 0.1, 0.9);
    // 数学库
    g.lineWidth = 1;
    g.strokeStyle = 'rgba(74,131,234,.34)';
    g.globalAlpha = open;
    g.beginPath();
    for (const r of roots) curve(g, r);
    g.stroke();
    for (const r of LIB) for (const q of r.list) {
      const d = Math.abs(q.x - TOWER.cx) / 900;
      if (d > open * 1.9) continue;
      g.globalAlpha = clamp(1.25 - d * 0.85, 0.12, 1) * (0.62 + 0.38 * q.k);
      g.fillStyle = '#6f9ff0';
      g.fillRect(q.x, r.y, q.w, 9);
    }
    g.globalAlpha = 1;
    // 细线，按上面那块的状态取色
    let last = null;
    const flush = () => last && g.stroke();
    for (const s of links) {
      const p = own[s.b.id], q = own[s.a.id], grown = ramp(t, 0.15 + s.b.l * 0.09, 0.6 + s.b.l * 0.09);
      if (!grown) continue;
      if (last !== s.b) {
        flush();
        last = s.b;
        g.beginPath();
        const v = Math.min(p.v, 1);
        g.strokeStyle = v > 0.5 ? tone(s.b.l / TOP) : '#aabfe6';
        g.lineWidth = v > 0.5 ? 1.5 : 1.1;
        g.globalAlpha = grown * (v > 0.5 ? 0.72 : 0.6) * (1 - 0.86 * p.dim);
      }
      if (gone !== s.a.id && q.dim <= p.dim + 0.5) curve(g, s);
    }
    flush();
    g.globalAlpha = 1;
    // 依据沿细线往上送
    g.fillStyle = '#fff';
    for (let i = 5; i < links.length; i += 17) {
      const s = links[i], p = own[s.b.id];
      if (p.v < 0.9 || p.dim > 0.4 || own[s.a.id].v < 0.9) continue;
      const u = (t * 0.36 + i * 0.618) % 1, v = 1 - u, bend = v * v * (3 - 2 * v);
      g.globalAlpha = Math.min(1, 5 * u, 5 * v);
      g.beginPath();
      g.arc(s.x1 + (s.x2 - s.x1) * bend, s.y1 + (s.y2 - s.y1) * (v ** 3 + 1.5 * v * u), 2.6, 0, 7);
      g.fill();
      g.lineWidth = 1.2;
      g.strokeStyle = tone(s.b.l / TOP);
      g.stroke();
    }
    // 块
    for (const b of bricks) {
      const o = own[b.id], k = ramp(t, 0.1 + b.l * 0.09, 0.55 + b.l * 0.09);
      if (!k) continue;
      const cx = b.x + b.w / 2, W = b.w * k, x = cx - W / 2, lift = b === hot ? 3 : 0, y = b.y - lift;
      g.globalAlpha = Math.min(1, k * 3) * (1 - 0.8 * o.dim);
      if (b.id === gone) {
        g.fillStyle = 'rgba(255,255,255,.8)';
        g.fillRect(x, y, W, b.h);
        g.setLineDash([6, 4]);
        g.lineDashOffset = -t * 7;
        g.lineWidth = 2.2;
        g.strokeStyle = RED;
        g.strokeRect(x + 1, y + 1, W - 2, b.h - 2);
        g.setLineDash([]);
        continue;
      }
      if (o.v < 1) {
        g.fillStyle = '#fff';
        g.fillRect(x, y, W, b.h);
        g.lineWidth = 1.5;
        g.strokeStyle = b.goal ? INK : '#9db4e0';
        g.strokeRect(x + 0.75, y + 0.75, W - 1.5, b.h - 1.5);
      }
      if (o.v > 0) {
        const f = b.goal ? '#ffde57' : tone(b.l / TOP), d = b.goal ? '#e2b93f' : tone(b.l / TOP, 0.42), top = b.h * (1 - o.v);
        g.fillStyle = f;
        g.fillRect(x, y + top, W, b.h - top);
        g.fillStyle = d;
        g.fillRect(x, y + b.h - Math.min(5, b.h - top), W, Math.min(5, b.h - top) + (b.goal ? 2 : lift));
        if (!b.goal && o.v >= 1) {
          g.fillStyle = 'rgba(255,255,255,.3)';
          g.fillRect(x, y, W, 1.5);
          g.beginPath();
          g.moveTo(cx - 6, y + 13.5);
          g.lineTo(cx - 1.5, y + 18);
          g.lineTo(cx + 6.5, y + 8.5);
          g.lineWidth = 2.4;
          g.strokeStyle = '#fff';
          g.lineCap = 'round';
          g.stroke();
          g.lineCap = 'butt';
        }
      }
      if (b === hot && b.id !== gone) { g.lineWidth = 2; g.strokeStyle = INK; g.strokeRect(x - 1, y - 1, W + 2, b.h + 2); }
      if (b.goal && k > 0.9) text(g, say(`task.math.${gone != null && o.want === 0 && o.v < 0.5 ? 'fail' : o.v >= 1 ? 'done' : 'todo'}`), cx, y + b.h / 2 - 1, 27, INK, 900);
    }
    g.globalAlpha = 1;
    // 检验线，跟着正在核对的那一层
    const live = bricks.filter((b) => own[b.id].want && own[b.id].v < 1 && now >= own[b.id].at - 0.05);
    if (live.length && t > 0.6) {
      const row = bricks.filter((b) => b.l === live[0].l), x0 = row[0].x - 16, x1 = row.at(-1).x + row.at(-1).w + 16, o = own[live[0].id], y = live[0].y + live[0].h * (1 - o.v);
      g.fillStyle = '#ffde57';
      g.fillRect(x0, y - 2, x1 - x0, 4);
      g.fillStyle = '#c99b00';
      g.fillRect(x0, y + 2, x1 - x0, 1.5);
    }
    if (gone != null) { const b = bricks[gone]; label(g, say('task.math.gap'), b.x + b.w / 2, b.y + b.h + 13, RED); }
  }

  /* ---------- 状态 ---------- */
  function step(t, dt) {
    now = t;
    const cone = hot && under(hot);
    bricks.forEach((b, i) => {
      const o = own[i], dim = cone && b !== hot && !cone.has(b) ? 1 : 0;
      o.dim += (dim - o.dim) * (dt ? 1 - Math.exp(-14 * dt) : 1);
      if (run?.calm ?? reduced()) o.v = o.want;
      else if (t >= o.at) o.v = clamp(o.v + (o.want ? 1 : -1) * dt * 6);
    });
  }
  function tell() {
    const n = gone != null ? bricks.filter((b) => !own[b.id].want && b.id !== gone).length : under(hot ?? goal).size;
    count.innerHTML = say(`task.math.${gone != null ? 'lost' : 'needs'}`, { n: `<b>${n}</b>` });
    reset.disabled = gone == null;
  }
  function pull(b) {
    if (gone != null) back2();
    gone = b.id;
    const lost = new Set(), go = (q) => q.up.forEach((a) => lost.has(a) || (lost.add(a), go(a)));
    go(b);
    for (const a of lost) Object.assign(own[a.id], { want: 0, at: now + (a.l - b.l) * 0.07 });
    own[b.id].want = 0;
    hot = null;
    tell();
    run.again();
  }
  function back2() {
    const from = bricks[gone].l;
    for (const b of bricks) if (!own[b.id].want) Object.assign(own[b.id], { want: 1, v: b.id === gone ? 1 : own[b.id].v, at: now + 0.15 + (b.l - from) * 0.13 });
    gone = null;
    tell();
    run.again();
  }
  const run = play(root, (t, dt) => { step(t, dt); tiles(t); draw(t); });
  tell();
  run.again();

  const find = (e) => {
    if (e.target.closest('button, a')) return null;
    const r = stage.getBoundingClientRect(), z = zoom(), x = (e.clientX - r.left - r.width / 2) / z.k + z.x, y = (e.clientY - r.top) / z.k + z.y;
    return bricks.find((b) => x > b.x - 5 && x < b.x + b.w + 5 && y > b.y - 8 && y < b.y + b.h + 10) ?? null;
  };
  const point = (b) => { if (b === hot) return; hot = b; stage.parentElement.classList.toggle('can-pick', !!b); tell(); run.again(); };
  root.addEventListener('pointermove', (e) => e.pointerType === 'mouse' && point(find(e)));
  root.addEventListener('pointerleave', () => point(null));
  root.addEventListener('click', (e) => { const b = find(e); if (!b || b.goal) return; if (b.id === gone) back2(); else pull(b); });
  reset.addEventListener('click', () => gone != null && back2());
}

function text(g, s, x, y, size, c, weight = 700) {
  g.font = `${weight} ${size}px Song, 'Source Han Serif SC', SimSun, serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = c;
  g.fillText(s, x, y);
}
function label(g, s, x, y, c) {
  g.font = "700 15px Song, 'Source Han Serif SC', SimSun, serif";
  const w = g.measureText(s).width + 18;
  g.fillStyle = c;
  g.fillRect(x - w / 2, y - 12, w, 24);
  text(g, s, x, y, 15, '#fff');
}
