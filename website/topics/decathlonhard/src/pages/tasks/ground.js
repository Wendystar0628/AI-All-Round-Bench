// 每一段的地面：上沿的形状取自这道题的东西，压在上一段的下沿上；里面再衬一层浅色图形。
//   edge(slug)   上沿，画布 1440×80，下边接这一段的底色
//   scene(slug)  衬图，画布 1440×600
import { html, raw } from '../../core/index.js';

const range = (n, f) => Array.from({ length: n }, (_, i) => f(i));
const r1 = (v) => Math.round(v * 10) / 10;
const fill = (d, cls = 'g-base') => `<path class="${cls}" d="${d}"/>`;
const noise = (i) => (((Math.sin(i * 127.1 + 3.7) * 43758.5453) % 1) + 1) % 1;

/** 一格一格的轮廓：每格一个高度 */
const steps = (hs) => `M0 81${hs.map((h, i) => `V${h}H${r1(((i + 1) * 1440) / hs.length)}`).join('')}V81Z`;

const EDGE = {
  // 跑道的弧
  robot: () => fill('M0 81V62Q720 -26 1440 62V81Z'),
  // 多面体零件的棱
  nphard() {
    const at = range(17, (i) => [i * 90, 10 + noise(i) * 48]);
    return fill(`M0 81L${at.map(([x, y]) => `${x} ${r1(y)}`).join('L')}V81Z`) + at.slice(1).map(([x, y], i) => fill(`M${at[i][0]} ${r1(at[i][1])}L${x} ${r1(y)}L${x - 45 + noise(i + 40) * 30} 81Z`, i % 2 ? 'g-lit' : 'g-dim')).join('');
  },
  // 仓库的地砖
  planning: () => fill(steps([60, 60, 40, 40, 20, 20, 40, 60, 60, 60, 40, 20, 20, 0, 0, 20, 40, 40, 60, 60, 40, 40, 20, 40])),
  // 展厅的圆台
  spatial: () => fill('M0 81V72C240 8 480 0 720 0S1200 8 1440 72V81Z') + fill('M0 80C240 20 480 12 720 12S1200 20 1440 80', 'g-line'),
  // 齿条
  mechanical: () => fill(`M0 81V34${range(20, (i) => `H${i * 72 + 14}L${i * 72 + 24} 4H${i * 72 + 48}L${i * 72 + 58} 34`).join('')}H1440V81Z`),
  // 走线和焊盘
  electronics: () => fill('M0 81V58H210L250 18H520L556 54H770L806 18H930L962 50H1190L1230 10H1440V81Z') + ['M0 70H214L254 30H516L552 66H774L810 30H926L958 62H1194L1234 22H1440', 'M0 82H218L258 42H512L540 70'].map((d) => fill(d, 'g-line')).join('') + [[380, 30], [650, 66], [868, 30], [1076, 62], [1340, 22]].map(([x, y]) => `<circle class="g-pad" cx="${x}" cy="${y}" r="6"/>`).join(''),
  // 一位一位的数据
  systems: () => fill(steps(range(48, (i) => (noise(i + 8) > 0.5 ? 24 : 54)))),
  // 棋盘的边
  game: () => fill('M0 81V64L1440 8V81Z') + fill('M0 80V64L1440 8V26Z', 'g-dim'),
  // 水面
  arena: () => fill(`M0 81V40${range(12, (i) => `Q${i * 120 + 30} ${i % 2 ? 6 : 12} ${i * 120 + 60} 40T${i * 120 + 120} 40`).join('')}V81Z`) + fill(`M0 60${range(12, (i) => `Q${i * 120 + 30} 32 ${i * 120 + 60} 60T${i * 120 + 120} 60`).join('')}`, 'g-line'),
  // 一层层往上搭
  math: () => fill(steps([72, 60, 60, 48, 48, 36, 36, 24, 24, 12, 12, 0, 0, 12, 12, 24, 24, 36, 36, 48, 48, 60, 60, 72])),
};

const gear = (cx, cy, n, m) => {
  const R = (n * m) / 2;
  const at = (a, r) => `${r1(cx + Math.cos(a) * r)} ${r1(cy + Math.sin(a) * r)}`;
  const s = Math.PI / n;
  return `<g class="g-turn" style="transform-origin:${cx}px ${cy}px;--s:${n * 4}s">${fill(`M${range(n, (i) => [at(i * 2 * s - 0.62 * s, R - m), at(i * 2 * s - 0.26 * s, R + m), at(i * 2 * s + 0.26 * s, R + m), at(i * 2 * s + 0.62 * s, R - m)].join('L')).join('L')}Z`, 'g-lit')}<circle class="g-line" cx="${cx}" cy="${cy}" r="${R * 0.76}"/><circle class="g-base" cx="${cx}" cy="${cy}" r="${R * 0.3}"/></g>`;
};

const SCENE = {
  robot: () => fill('M-400 560C300 440 1000 440 1900 590V800H-400Z', 'g-track') + range(5, (i) => fill(`M-400 ${580 + i * 34}C300 ${462 + i * 40} 1000 ${462 + i * 40} 1900 ${610 + i * 34}`, 'g-white')).join(''),
  nphard: () => range(9, (i) => {
    const x = 120 + i * 170, y = 380 + noise(i) * 220, R = 60 + noise(i + 5) * 60;
    const at = range(6, (k) => [x + Math.cos(k * 1.047 + i) * R * (0.7 + noise(i * 7 + k) * 0.4), y + Math.sin(k * 1.047 + i) * R * (0.7 + noise(i * 5 + k) * 0.4)]);
    return at.map((a, k) => fill(`M${r1(a[0])} ${r1(a[1])}L${r1(at[(k + 1) % 6][0])} ${r1(at[(k + 1) % 6][1])}L${r1(x - R * 0.15)} ${r1(y - R * 0.2)}Z`, ['g-lit', 'g-dim', 'g-mid'][(k + i) % 3])).join('');
  }).join(''),
  planning: () => range(34, (i) => fill(`M${-700 + i * 92} 700L${100 + i * 92} 90M${-700 + i * 92} 90L${100 + i * 92} 700`, 'g-line')).join(''),
  spatial: () => range(4, (i) => `<ellipse class="g-line" cx="560" cy="470" rx="${290 + i * 130}" ry="${70 + i * 34}"/>`).join('') + '<ellipse class="g-lit" cx="560" cy="470" rx="290" ry="70"/>',
  mechanical: () => gear(1290, 130, 34, 13) + gear(1012, 452, 22, 13) + gear(560, 470, 16, 13),
  electronics: () => range(9, (i) => fill(`M-400 ${120 + i * 26}H${360 - i * 18}L${460 - i * 18} ${220 + i * 26}H1900`, 'g-line')).join(''),
  systems: () => range(9, (r) => range(30, (c) => (noise(r * 30 + c) > 0.62 ? `<rect class="${noise(r + c * 9) > 0.5 ? 'g-lit' : 'g-dim'}" x="${c * 60 - 160}" y="${40 + r * 60}" width="52" height="52"/>` : '')).join('')).join(''),
  game: () => range(24, (i) => fill(`M${-500 + i * 110} 700L${20 + i * 110} 40M-300 ${60 + i * 46}L1900 ${-20 + i * 46}`, 'g-line')).join(''),
  arena: () => range(7, (i) => fill(`M-400 ${150 + i * 62}${range(12, (k) => `Q${k * 220 - 345} ${118 + i * 62} ${k * 220 - 290} ${150 + i * 62}T${k * 220 - 180} ${150 + i * 62}`).join('')}`, 'g-line')).join(''),
  math: () => range(8, (r) => range(r + 4, (c) => `<rect class="${noise(r * 12 + c) > 0.6 ? 'g-lit' : 'g-line'}" x="${r1(520 - (r + 4) * 58 + c * 116)}" y="${70 + r * 66}" width="108" height="58"/>`).join('')).join(''),
};

export const edge = (slug) => html`<svg class="edge" viewBox="0 0 1440 80" preserveAspectRatio="none" aria-hidden="true">${raw(EDGE[slug]())}</svg>`;
export const ground = (slug) => html`<svg class="ground" viewBox="0 0 1440 600" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${raw(SCENE[slug]())}</svg>`;
