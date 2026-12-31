// 存为图片：把一块榜画成 1200 宽、两倍清晰度的 PNG。画面和网页同一套字、同一套颜色，按现在的筛选、排序、权重和口径画。
//
//   wireImages(root, data, { total: () => ({ ids }), versus, cost, task: (key) => ({ ids }), matrix: () => ({ ids }) })
//   按钮写 data-image="total"，单题榜写 data-image="task:robot"
import { fmtCNY, fmtDate, fmtScore, fmtTokens, fmtTotal, links, pick, t } from '../core/index.js';
import { costAmount, getBasis } from '../ui/index.js';
import { splitTitle } from '../ui/title.js';
import { save } from './download.js';
import { getWeights, standing } from './state.js';
import { resultParts as parts } from './table.js';

const W = 1200;
const PAD = 56;
const R = W - PAD;
const INK = '#16223a';
const DIM = '#5f6b84';
const NAVY = '#1d2c4e';
const BLUE = '#7aa7ec';
const LINE = '#d8e0ed';
const SUN = '#ffde57';
const SERIF = "'Bodoni','Song','Source Han Serif SC','Songti SC',serif";
const FIGURES = "'Bodoni Num','Bodoni','Song',serif";

const icons = new Map();
const loadIcon = (logo) => {
  if (!icons.has(logo)) icons.set(logo, new Promise((ok) => {
    const im = new Image();
    im.onload = () => ok(im);
    im.onerror = () => ok(null);
    im.src = links.asset(`logos/${logo}.svg`);
  }));
  return icons.get(logo);
};

/** 一支笔：t 写字，返回宽度；fit 放不下时缩字 */
function pen(ctx, logos) {
  const p = {
    ctx,
    text(s, x, y, { size = 18, weight = 500, color = INK, align = 'left', italic = false, num = false, max } = {}) {
      const set = (v) => (ctx.font = `${italic ? 'italic ' : ''}${weight} ${v}px ${num ? FIGURES : SERIF}`);
      set(size);
      const w = ctx.measureText(s).width;
      if (max && w > max) set((size * max) / w);
      ctx.fillStyle = color;
      ctx.textAlign = align;
      ctx.fillText(s, x, y);
      return Math.min(w, max ?? w);
    },
    // 一格里写一行或两行，上下居中在 mid
    lines(list, x, mid, { size = 15, max = 200, ...more } = {}) {
      const on = list.filter(Boolean);
      on.forEach((s, i) => p.text(s.trim(), x, mid + size * 0.36 + (i - (on.length - 1) / 2) * size * 1.4, { size, max, ...more }));
    },
    rect: (x, y, w, h, color) => ((ctx.fillStyle = color), ctx.fillRect(x, y, w, h)),
    line(pts, color, width = 1) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.stroke();
    },
    icon: (m, x, y, s = 22) => logos.get(m.logo) && ctx.drawImage(logos.get(m.logo), x, y, s, s),
    name(m, x, y, { size = 19, max = 300, short = false } = {}) {
      p.icon(m, x, y - size + 2, size + 3);
      const w = p.text(short ? m.short || m.name : m.name, x + size + 12, y, { size, weight: 600, max: max - size - 12 });
      if (!short && m.effort && w + size + 90 < max) p.text(`(${m.effort})`, x + size + 18 + w, y, { size: size - 3, italic: true, color: DIM });
    },
    // 0–100 的条和刻度
    axis(x, y, w, h) {
      for (const v of [0, 20, 40, 60, 80, 100]) {
        p.text(String(v), x + (w * v) / 100, y - 10, { size: 14, color: DIM, align: 'center', num: true });
        p.line([[x + (w * v) / 100, y], [x + (w * v) / 100, y + h]], LINE);
      }
    },
    bar: (v, x, y, w, h = 16) => p.rect(x, y - h / 2, (w * v) / 100, h, BLUE),
    // 宋体的一横，收笔一个三角
    rule(y, x1 = PAD, x2 = R) {
      p.line([[x1, y], [x2, y]], NAVY, 1.5);
      ctx.fillStyle = NAVY;
      ctx.beginPath();
      ctx.moveTo(x2 - 30, y + 0.75);
      ctx.lineTo(x2 - 18, y - 16);
      ctx.lineTo(x2, y + 0.75);
      ctx.fill();
    },
  };
  return p;
}

const c = (k, v) => t(`common.board.${k}`, v);
const rowH = (n) => (n > 10 ? 42 : 56);

const bodies = {
  total(data, { ids }) {
    const now = standing();
    const basis = getBasis();
    const h = rowH(ids.length);
    return {
      title: t('common.nav.leaderboard'),
      sub: [c(getWeights() ? 'customTotal' : 'total'), t(`common.cost.${basis}`), getWeights() && c('custom')],
      height: 40 + ids.length * h,
      draw(p, y) {
        const x = 480;
        const w = 340;
        p.axis(x, y + 36, w, ids.length * h);
        for (const [name, at] of [['total', 920], ['cost', 1030], ['tokens', R]]) p.text(c(name), at, y + 26, { size: 15, weight: 600, color: DIM, align: 'right' });
        ids.forEach((id, i) => {
          const m = data.model(id);
          const s = now.of(id);
          const cost = data.cost(id);
          const mid = y + 36 + h * (i + 0.5);
          p.text(String(s.rank), PAD + 4, mid + 9, { size: 26, weight: 600, italic: true, color: NAVY });
          p.name(m, PAD + 56, mid + 7, { max: 350 });
          p.bar(s.total, x, mid, w);
          if (s.rank === 1) p.rect(856, mid - 16, 72, 32, SUN);
          p.text(fmtTotal(s.total), 920, mid + 8, { size: 23, weight: 600, align: 'right', num: true });
          p.text(fmtCNY(costAmount(cost, basis), cost.estimated), 1030, mid + 6, { size: 17, align: 'right', num: true });
          p.text(fmtTokens(cost.tokens), R, mid + 6, { size: 17, align: 'right', num: true });
        });
      },
    };
  },
  task(data, { ids, key }) {
    const task = data.task(key);
    const h = rowH(ids.length);
    return {
      title: pick(task.area),
      sub: [pick(task.title)],
      height: 40 + ids.length * h,
      draw(p, y) {
        const x = 480;
        const w = 340;
        p.axis(x, y + 36, w, ids.length * h);
        p.text(c('score'), 920, y + 26, { size: 15, weight: 600, color: DIM, align: 'right' });
        p.text(c('result'), 950, y + 26, { size: 15, weight: 600, color: DIM });
        ids.forEach((id, i) => {
          const r = data.result(id, key);
          const mid = y + 36 + h * (i + 0.5);
          p.text(String(r.rank), PAD + 4, mid + 9, { size: 26, weight: 600, italic: true, color: NAVY });
          p.name(data.model(id), PAD + 56, mid + 7, { max: 350 });
          p.bar(r.score, x, mid, w);
          if (r.rank === 1 && r.score > 0) p.rect(846, mid - 16, 82, 32, SUN);
          p.text(fmtScore(r.score), 920, mid + 8, { size: 22, weight: 600, align: 'right', num: true });
          p.lines(r.state ? [t(`common.state.${r.state}`)] : parts(r), 950, mid, { size: ids.length > 10 ? 14 : 15, color: DIM, max: R - 950 });
        });
      },
    };
  },
  versus(data, { ids, rows }) {
    const lane = 27;
    const h = ids.length * lane + 22;
    return {
      title: c('compare'),
      sub: [getWeights() && c('custom')],
      height: 44 + rows.length * h,
      draw(p, y) {
        const x = 480;
        const w = 520;
        p.axis(x, y + 36, w, rows.length * h);
        p.text(t('leaderboard.versus.gapCol'), R, y + 26, { size: 15, weight: 600, color: DIM, align: 'right' });
        rows.forEach((r, i) => {
          const top = y + 36 + i * h;
          p.line([[PAD, top], [R, top]], LINE);
          p.text(r.name, PAD, top + h / 2 + 6, { size: 18, weight: 600, max: 216 });
          ids.forEach((id, k) => {
            const mid = top + 11 + lane * (k + 0.5);
            p.name(data.model(id), 290, mid + 6, { size: 15, max: 176, short: true });
            p.bar(r.values[k], x, mid, w, 13);
            p.text(r.fmt(r.values[k]), x + (w * r.values[k]) / 100 + 8, mid + 6, { size: 16, weight: r.values[k] === r.top ? 600 : 500, num: true });
          });
          p.text(r.fmt(r.gap), R, top + h / 2 + 6, { size: 18, weight: 600, align: 'right', num: true });
        });
      },
    };
  },
  cost(data, { shot, key }) {
    const s = shot;
    const k = (W - 2 * PAD) / s.w;
    return {
      title: t('leaderboard.cost.title'),
      sub: [key === 'total' ? c(getWeights() ? 'customTotal' : 'total') : pick(data.task(key).area), t(`common.cost.${key === 'total' ? getBasis() : 'api'}`)],
      height: s.h * k,
      draw(p, y0) {
        const { ctx } = p;
        ctx.save();
        ctx.translate(PAD, y0);
        ctx.scale(k, k);
        const bottom = s.h - s.m.b;
        for (const v of [0, 20, 40, 60, 80, 100]) {
          if (v) p.line([[s.m.l, s.y(v)], [s.w - s.m.r, s.y(v)]], LINE);
          p.text(String(v), s.m.l - 10, s.y(v) + 5, { size: 14, color: DIM, align: 'right', num: true });
        }
        p.line([[s.m.l, s.m.t - 8], [s.m.l, bottom], [s.w - s.m.r, bottom]], '#a3b3cf');
        for (const v of s.x.ticks(s.w < 640 ? 4 : 9)) p.text(v.toLocaleString('en-US'), s.x(v), bottom + 23, { size: 14, color: DIM, align: 'center', num: true });
        p.text(s.xTitle, s.w - s.m.r, s.h - 6, { size: 15, weight: 600, align: 'right', color: DIM });
        p.text(s.yTitle, s.m.l + 8, s.m.t - 16, { size: 15, weight: 600, color: DIM });
        for (const [, list] of s.vendors) p.line(list.map((q) => s.at.get(q.id)), '#a3b3cf');
        p.line(s.front.map((q) => s.at.get(q.id)), '#4f80d0', 2);
        for (const q of s.pts) {
          const [x, y] = s.at.get(q.id);
          const front = s.front.includes(q);
          ctx.beginPath();
          ctx.arc(x, y, s.r, 0, 7);
          ctx.fillStyle = '#fff';
          ctx.fill();
          ctx.strokeStyle = front ? '#4f80d0' : '#a3b3cf';
          ctx.lineWidth = front ? 2 : 1;
          ctx.stroke();
          p.icon(data.model(q.id), x - s.r * 0.6, y - s.r * 0.6, s.r * 1.2);
          const n = s.names.get(q.id);
          if (n?.on) p.text(data.model(q.id).name, n.x1, n.y2 - 5, { size: 14, weight: front ? 600 : 500 });
        }
        ctx.restore();
      },
    };
  },
  matrix(data, { ids }) {
    const now = standing();
    const h = ids.length > 10 ? 36 : 46;
    const x = 400;
    const w = (R - x) / 10;
    return {
      title: t('common.nav.boards'),
      sub: [t('boards.view.matrix')],
      height: 70 + ids.length * h,
      draw(p, y) {
        p.text(c('total'), x - 22, y + 50, { size: 14, weight: 600, color: DIM, align: 'right' });
        data.tasks.forEach((task, i) => {
          const name = pick(task.area);
          p.lines(name.length > 5 ? splitTitle(name) : [name], x + w * (i + 0.5), y + 40, { size: 14, weight: 600, color: DIM, align: 'center', max: w - 4 });
        });
        ids.forEach((id, i) => {
          const top = y + 62 + i * h;
          const s = now.of(id);
          p.text(String(s.rank), PAD, top + h / 2 + 8, { size: 21, weight: 600, italic: true, color: NAVY });
          p.name({ ...data.model(id), effort: null }, PAD + 38, top + h / 2 + 6, { size: 17, max: 240 });
          p.text(fmtTotal(s.total), x - 22, top + h / 2 + 7, { size: 19, weight: 600, align: 'right', num: true });
          data.tasks.forEach((task, k) => {
            const r = data.result(id, task.key);
            p.ctx.globalAlpha = 0.04 + (r.score / 100) * 0.86;
            p.rect(x + w * k + 1, top + 1, w - 2, h - 2, BLUE);
            p.ctx.globalAlpha = 1;
            if (r.rank === 1 && r.score > 0) p.rect(x + w * (k + 0.5) - 29, top + h / 2 - 13, 58, 26, SUN);
            p.text(fmtScore(r.score), x + w * (k + 0.5), top + h / 2 + 6, { size: 15, weight: r.rank === 1 && r.score > 0 ? 600 : 500, align: 'center', num: true });
          });
        });
      },
    };
  },
};

export async function drawPoster(data, kind, arg) {
  const body = bodies[kind](data, arg);
  const logos = new Map();
  await Promise.all([...new Set(data.models.map((m) => m.logo))].map(async (l) => logos.set(l, await loadIcon(l))));
  const words = `${body.title}${t('common.site.name')}${data.models.map((m) => m.name).join('')}${data.tasks.map((x) => pick(x.area)).join('')}`;
  await Promise.all([500, 600, 900].map((w) => document.fonts.load(`${w} 20px ${SERIF}`, words).catch(() => {})));
  await document.fonts.load(`600 20px ${FIGURES}`, '0123456789').catch(() => {});
  const head = 150;
  const H = Math.round(head + body.height + 84);
  const canvas = Object.assign(document.createElement('canvas'), { width: W * 2, height: H * 2 });
  const ctx = canvas.getContext('2d');
  ctx.scale(2, 2);
  const p = pen(ctx, logos);
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#fff');
  sky.addColorStop(1, '#f3f7fd');
  p.rect(0, 0, W, H, sky);
  const wide = p.text(body.title, PAD, 92, { size: 46, weight: 900, color: '#18233e', max: 700 });
  p.text(body.sub.filter(Boolean).join('    '), PAD + wide + 20, 92, { size: 18, color: DIM, max: R - PAD - wide - 60 });
  p.rule(116);
  body.draw(p, head);
  p.text(t('common.site.name'), PAD, H - 28, { size: 17, weight: 600, color: NAVY });
  p.text(fmtDate(data.updated), R, H - 28, { size: 16, color: DIM, align: 'right', num: true });
  return new Promise((ok) => canvas.toBlob(ok, 'image/png'));
}

export function wireImages(root, data, views) {
  root.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-image]');
    if (!b || b.disabled) return;
    const [kind, key] = b.dataset.image.split(':');
    const arg = views[kind](key);
    if (!arg || (kind === 'cost' && !arg.shot)) return;
    const text = b.lastChild;
    const old = text.textContent;
    b.disabled = true;
    text.textContent = c('saving');
    try {
      save(await drawPoster(data, kind, arg), `ai-decathlon-hard-${key ?? kind}-${data.updated}.png`);
    } finally {
      b.disabled = false;
      text.textContent = old;
    }
  });
}
