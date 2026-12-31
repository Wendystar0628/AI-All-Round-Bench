// 题名右边的图：十题的限时画成十圈，从正上方起顺时针量，四分之三圈是 180 分钟，长的在外。
// 每一圈是到题目详情的链接；指着它时中间显示这一题的分钟数
import { fmtHours, html, links, pick, raw, t } from '../../core/index.js';

const C = 280;
const FULL = 240; // 一整圈合多少分钟
const R = (i) => 236 - i * 18.4;
const at = (r, m) => {
  const a = (m / FULL) * 2 * Math.PI - Math.PI / 2;
  return [(C + r * Math.cos(a)).toFixed(1), (C + r * Math.sin(a)).toFixed(1)];
};

export function dial(data) {
  const list = [...data.tasks].sort((a, b) => b.minutes - a.minutes);
  const total = list.reduce((n, x) => n + x.minutes, 0);
  let ticks = '';
  for (let m = 0; m <= 180; m += 5) {
    const long = m % 30 === 0;
    const [x1, y1] = at(250, m);
    const [x2, y2] = at(long ? 262 : 256, m);
    ticks += `<path class="ab-tick${long ? ' is-long' : ''}" d="M${x1} ${y1}L${x2} ${y2}"/>`;
    if (m % 60 === 0) {
      const [x, y] = at(m === 60 ? 272 : 276, m);
      ticks += `<text class="ab-tick-num" x="${x}" y="${+y + (m === 0 ? 2 : 6)}" text-anchor="${m === 60 ? 'start' : m === 180 ? 'end' : 'middle'}">${m}</text>`;
    }
  }
  const ring = (x, i) => {
    const r = R(i);
    const [ex, ey] = at(r, x.minutes);
    return html`<a class="ab-ring" href="${links.task(x)}" data-minutes="${x.minutes}" style="--i:${i}" aria-label="${pick(x.area)} ${t('about.minutes', { n: x.minutes })}">
      <circle class="ab-ring-hit" cx="${C}" cy="${C}" r="${r}" pathLength="${FULL}" stroke-dasharray="180 ${FULL}" transform="rotate(-90 ${C} ${C})"/>
      <circle class="ab-ring-track" cx="${C}" cy="${C}" r="${r}" pathLength="${FULL}" stroke-dasharray="180 ${FULL}" transform="rotate(-90 ${C} ${C})"/>
      <circle class="ab-ring-bar" cx="${C}" cy="${C}" r="${r}" pathLength="${FULL}" style="--m:${x.minutes}" transform="rotate(-90 ${C} ${C})"/>
      <circle class="ab-ring-end" cx="${ex}" cy="${ey}" r="3.4"/>
      <rect class="ab-ring-hit is-label" x="60" y="${C - r - 9}" width="${C - 60}" height="18"/>
      <text class="ab-ring-name" x="${C - 10}" y="${C - r + 5.5}" text-anchor="end">${pick(x.area)}</text>
      <text class="ab-hub-num is-one" x="${C}" y="${C + 10}" text-anchor="middle">${x.minutes}</text>
      <text class="ab-hub-unit is-one" x="${C}" y="${C + 30}" text-anchor="middle">${t('about.minutes', { n: '' }).trim()}</text>
    </a>`;
  };
  const [num, unit] = fmtHours(total / 60).split(' ');
  return html`<svg class="ab-dial" viewBox="0 0 560 560" data-dial role="group" aria-label="${t('about.limits')}">
    <path class="ab-face" d="M${C} ${C}V${C - 250}A250 250 0 1 1 ${C - 250} ${C}Z"/><path class="ab-rim" d="M${C} ${C - 250}A250 250 0 1 1 ${C - 250} ${C}"/>
    <g aria-hidden="true">${raw(ticks)}</g>
    <circle class="ab-hub" cx="${C}" cy="${C}" r="54"/>
    ${list.map(ring)}
    <g class="ab-hand" aria-hidden="true"><path d="M${C} ${C - 52}V${C - 262}"/><path class="is-tip" d="M${C - 6} ${C - 262}L${C} ${C - 248}L${C + 6} ${C - 262}Z"/></g>
    <g class="ab-hub-all"><text class="ab-hub-num" x="${C}" y="${C + 10}" text-anchor="middle">${parseFloat(num)}</text><text class="ab-hub-unit" x="${C}" y="${C + 30}" text-anchor="middle">${unit}</text><text class="ab-hub-unit" x="${C}" y="${C - 27}" text-anchor="middle">${t('about.limits')}</text></g>
  </svg>`;
}
