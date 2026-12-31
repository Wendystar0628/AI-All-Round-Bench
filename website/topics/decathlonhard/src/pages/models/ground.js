// 本页的两处背景：页头是测量立尺，开销是一格一格的额度
import { html, raw } from '../../core/index.js';

const sheet = (w, h, inner, fit = 'xMidYMin slice') => html`<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="${fit}">${raw(inner)}</svg>`;

/** 一根立尺：细杆、隔一格一块的色块、每格一道刻度，每 5 格一道长的带数字 */
function rod(x, w, step, y0, y1, { main = 'bd-main', num = 0 } = {}) {
  let s = `<path class="${main}" d="M${x} ${y0}V${y1}M${x + w} ${y0}V${y1}M${x - 8} ${y0}H${x + w + 8}"/>`;
  for (let i = 0, y = y0; y < y1; i++, y += step) {
    if (i % 2) s += `<rect class="bd-face" x="${x + (i % 4 === 1 ? 0 : w / 2)}" y="${y}" width="${w / 2}" height="${step}"/>`;
    s += `<path class="bd-line" d="M${x + w} ${y}h${i % 5 ? 7 : 16}"/>`;
    if (num && i % 5 === 0) s += `<text class="bd-text" x="${x + w + 24}" y="${y + num / 3}" font-size="${num}" style="font-weight:500;fill:var(--bd-small)">${100 - i}</text>`;
  }
  return s;
}
export const rods = () => [
  { depth: 0.2, drift: [0, 40, 34], fade: 'bottom', art: sheet(1920, 350, rod(1208, 54, 27, -60, 600, { num: 30 }) + rod(1846, 34, 17, 40, 600) + rod(96, 30, 15, -90, 600)) },
  { depth: 0.6, drift: [0, -30, 26], fade: 'bottom', art: sheet(1920, 350, rod(1336, 24, 12, 70, 600, { main: 'bd-accent' }) + rod(1740, 44, 22, -260, 300) + rod(196, 48, 24, 220, 600)) },
];

/** 斜放的方格，格子大小不一，从右下往上散开 */
function grid(x, y, n, size, seed) {
  let s = '';
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) {
      const k = (i * 7 + j * 13 + seed) % 11;
      if (i + j < n * 0.55 + (k % 4)) continue;
      const c = k < 3 ? 'bd-small' : k < 7 ? 'bd-face' : '';
      s += `<rect ${c ? `class="${c}"` : 'class="bd-line"'} x="${x + i * size}" y="${y + j * size}" width="${size - 5}" height="${size - 5}"/>`;
    }
  return `<g transform="skewX(-18)">${s}</g>`;
}
export const cells = () => [
  { depth: 0.2, drift: [26, 0, 40], fade: 'top', art: sheet(1920, 640, grid(1500, 60, 12, 56, 1), 'xMaxYMax slice') },
  { depth: 0.6, drift: [-22, 0, 30], fade: 'top', art: sheet(1920, 640, grid(-60, 330, 9, 36, 5), 'xMinYMax slice') },
];
