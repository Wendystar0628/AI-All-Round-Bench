// 存为图片和下载数据，点到时才载入。图片在画布上重画一遍，构图固定，和当时的窗口宽窄无关
import { fmtCNY, fmtDate, fmtHours, fmtScore, fmtTokens, fmtTotal, lang, links, modelLabel, pick, t } from '../../core/index.js';
import { planText, splitTitle } from '../../ui/index.js';

function give(blob, id, ext) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `AI-Decathlon-Hard_${id}.${ext}`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

/* ---------- 数据：只有这一个型号 ---------- */

export function csv({ data, id }) {
  const T = (k) => t(`models.table.${k}`);
  const cell = (v) => (/[",\n]/.test((v = String(v ?? ''))) ? `"${v.replaceAll('"', '""')}"` : v);
  const rows = data.tasks.map((x) => {
    const r = data.result(id, x.key);
    return [pick(x.area), pick(x.title), fmtScore(r.score), r.rank, r.state ? t(`common.state.${r.state}`) : pick(r.result), r.minutes, x.minutes, r.tokens, r.api_cny];
  });
  const text = [[T('task'), T('title'), T('score'), T('rank'), T('result'), T('minutes'), T('limit'), T('tokens'), T('api')], ...rows].map((r) => r.map(cell).join(',')).join('\r\n');
  give(new Blob(['\ufeff', text], { type: 'text/csv' }), id, 'csv');
}

export function json({ data, id }) {
  const m = data.model(id);
  const { total, rank } = data.score(id);
  const body = {
    model: { id, name: m.name, effort: m.effort, vendor: m.vendor, agent: m.agent, tested: m.tested },
    updated: data.updated,
    total,
    rank,
    cost: data.cost(id),
    tasks: data.tasks.map((x) => ({ key: x.key, area: pick(x.area), title: pick(x.title), limit_minutes: x.minutes, ...data.result(id, x.key) })),
  };
  give(new Blob([JSON.stringify(body, null, 2)], { type: 'application/json' }), id, 'json');
}

/* ---------- 图片 ---------- */

const W = 1600;
const H = 1000;

export async function image({ data, id, root }) {
  const css = getComputedStyle(document.documentElement);
  const color = (k) => css.getPropertyValue(k).trim();
  const family = { serif: color('--serif'), num: color('--figures') };
  const [navy, ink2, ink3, blue] = ['--navy', '--ink-2', '--ink-3', '--blue-500'].map(color);
  const canvas = Object.assign(document.createElement('canvas'), { width: W * 2, height: H * 2 });
  const g = canvas.getContext('2d');
  g.scale(2, 2);

  const text = (s, x, y, size, { weight = 500, fill = navy, align = 'left', f = 'serif', style = '' } = {}) => {
    g.font = `${style} ${weight} ${size}px ${family[f]}`;
    g.fillStyle = fill;
    g.textAlign = align;
    g.fillText(s, x, y);
    return g.measureText(s).width;
  };
  const poly = (points, fill) => {
    g.fillStyle = fill;
    g.beginPath();
    points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.fill();
  };
  const rect = (x, y, w, h, fill) => ((g.fillStyle = fill), g.fillRect(x, y, w, h));
  /** 有台面和右侧面的一块 */
  const slab = (x, y, w, h, d, [front, top, side]) => {
    poly([[x, y], [x + d, y - d * 0.9], [x + w + d, y - d * 0.9], [x + w, y]], top);
    poly([[x + w, y], [x + w + d, y - d * 0.9], [x + w + d, y + h - d * 0.9], [x + w, y + h]], side);
    rect(x, y, w, h, front);
  };
  const load = async (img) => {
    img.loading = 'eager';
    await img.decode().catch(() => {});
    return img;
  };

  const m = data.model(id);
  const { total, rank } = data.score(id);
  const cost = data.cost(id);

  const sky = g.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#dce8fb');
  sky.addColorStop(0.45, '#f4f8fe');
  sky.addColorStop(1, '#ffffff');
  rect(0, 0, W, H, sky);

  // 页头
  rect(0, 0, W, 56, navy);
  g.save();
  g.translate(56, 12);
  g.fillStyle = color('--blue-600');
  g.fillRect(0, 0, 32, 32);
  g.fillStyle = '#fff';
  g.fill(new Path2D('M13.2 5.5H18.8V27H13.2Z'));
  g.fill(new Path2D('M4 15.4H21L24.6 10.6L28.6 15.6Q29 17.2 27.6 17.2H4Z'));
  g.restore();
  text(t('common.site.name'), 102, 36, 22, { weight: 700, fill: '#fff' });
  text(location.host + links.model(m), W - 56, 35, 17, { fill: color('--navy-dim'), align: 'right' });

  // 名字
  let size = 92;
  g.font = `700 ${size}px ${family.serif}`;
  const eff = m.effort ? ` (${m.effort})` : '';
  size = Math.min(size, (size * 900) / g.measureText(m.name).width);
  const w = text(m.name, 52, 150, size, { weight: 700 });
  if (eff) text(eff, 52 + w, 150, 34, { style: 'italic', fill: ink2 });
  rect(56, 188, 1090, 1.5, navy);
  poly([[1106, 188], [1126, 170], [1146, 188]], navy);
  const icon = root.querySelector('.mp-coin img');
  if (icon) g.drawImage(await load(icon), 56, 204, 26, 26);
  text([m.vendor, m.agent && `${t('models.agent')} ${m.agent}`, m.tested && `${t('models.tested')} ${fmtDate(m.tested)}`].filter(Boolean).join('　　'), 92, 224, 19, { weight: 600 });

  // 总分台
  slab(1196, 96, 318, 156, 26, [navy, '#eaf1fd', '#121c36']);
  text(t('common.scale.total'), 1222, 132, 19, { weight: 600, fill: color('--navy-ink') });
  text(`${t('common.rank.nth', { n: rank })} / ${data.order.length}`, 1494, 132, 19, { weight: 600, fill: color('--navy-ink'), align: 'right' });
  text(fmtTotal(total), 1220, 234, 108, { weight: 600, fill: '#fff', f: 'num' });

  // 四个数
  const strip = [
    [t('models.hours'), fmtHours(cost.hours), t('models.limit', { hours: fmtHours(data.tasks.reduce((n, x) => n + x.minutes, 0) / 60) })],
    [t('common.cost.plan'), fmtCNY(cost.cny, cost.estimated), cost.cny != null ? planText(cost.plan) : ''],
    [t('common.cost.api'), fmtCNY(cost.api_cny, cost.estimated), ''],
    [t('models.tokens'), fmtTokens(cost.tokens), ''],
  ];
  strip.forEach(([name, value, note], i) => {
    const x = 56 + i * 330 + (i > 1 ? 60 : 0);
    rect(x, 272, 1.5, 76, navy);
    text(name, x + 16, 288, 17, { weight: 600, fill: ink2 });
    text(value, x + 16, 324, 34, { weight: 600 });
    text(String(note), x + 16, 348, 16, { fill: ink2 });
  });

  // 竖柱图：0 在 800，一分 3.9 像素
  const X0 = 112;
  const STEP = (W - X0 - 56) / 10;
  const Y0 = 800;
  const U = 3.9;
  for (let v = 0; v <= 100; v += 20) {
    if (v) rect(X0, Y0 - v * U, W - X0 - 56, 1, 'rgb(185 203 235 / .5)');
    text(String(v), X0 - 14, Y0 - v * U + 6, 17, { fill: ink3, align: 'right', f: 'num' });
  }
  for (const [i, task] of data.tasks.entries()) {
    const r = data.result(id, task.key);
    const cx = X0 + STEP * (i + 0.5);
    const top = Y0 - r.score * U;
    rect(cx - 32, top, 64, r.score * U, blue);
    // 先描一圈底色，盖住从数字后面穿过的刻度线
    g.font = `600 27px ${family.num}`;
    g.textAlign = 'center';
    g.lineJoin = 'round';
    g.lineWidth = 9;
    g.strokeStyle = '#f7faff';
    g.strokeText(fmtScore(r.score), cx, top - 11);
    text(fmtScore(r.score), cx, top - 11, 27, { weight: 600, align: 'center', f: 'num' });
    if (r.state) text(t(`common.state.${r.state}`), cx, top - 44, 18, { weight: 600, fill: color('--coral-ink'), align: 'center' });
    const img = await load(root.querySelector(`[data-task="${task.key}"] .mp-prop`));
    const k = Math.min(78 / img.naturalWidth, 58 / img.naturalHeight);
    g.drawImage(img, cx - (img.naturalWidth * k) / 2, Y0 + 12 + (58 - img.naturalHeight * k) / 2, img.naturalWidth * k, img.naturalHeight * k);
    const name = pick(task.area);
    const lines = name.length > (lang === 'en' ? 12 : 6) ? splitTitle(name) : [name];
    lines.filter(Boolean).forEach((s, j) => text(s.trim(), cx, Y0 + 96 + j * 24, lang === 'en' ? 16 : 18, { weight: 600, align: 'center' }));
  }
  rect(X0, Y0, W - X0 - 56, 1.5, navy);
  text(t('common.scope'), 56, H - 24, 18, { fill: ink2 });
  text(t('common.shell.updated', { date: fmtDate(data.updated) }), W - 56, H - 24, 18, { fill: ink2, align: 'right' });

  give(await new Promise((done) => canvas.toBlob(done, 'image/png')), id, 'png');
}
