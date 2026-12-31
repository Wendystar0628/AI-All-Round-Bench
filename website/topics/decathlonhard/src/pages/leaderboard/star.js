// 总榜的主画面：十角折星，十个尖角对应十个领域。相似的风筝形一圈套一圈，每圈缩为 0.618，迎光和背光的两半深浅不同，像折纸。
import { html, raw } from '../../core/index.js';

const G = (Math.sqrt(5) - 1) / 2;
const R = 470;
const RINGS = 5;
const at = (n, j) => {
  const a = ((j * 36 + n * 18 - 90) * Math.PI) / 180;
  return [R * G ** n * Math.cos(a), R * G ** n * Math.sin(a)];
};
const d = (list) => `M${list.map((p) => p.map((v) => v.toFixed(1)).join(' ')).join('L')}Z`;
// 光从左上来
const tone = (list, lift) => {
  const [x, y] = list.reduce((s, p) => [s[0] + p[0] / 3, s[1] + p[1] / 3], [0, 0]);
  const k = 0.5 + 0.5 * Math.cos(Math.atan2(y, x) + (130 * Math.PI) / 180) * 0.55 + lift;
  return ['#c9dcf9', '#d6e4fb', '#e2ecfc', '#edf3fe', '#f8fbff'][Math.max(0, Math.min(4, Math.round(k * 4)))];
};

export function star() {
  let faces = '';
  let rims = '';
  for (let n = 0; n < RINGS; n++) {
    for (let j = 0; j < 10; j++) {
      // 尖角在第 n 圈，两翼在 n+1 圈，底在 n+2 圈
      const [tip, right, left, foot] = [at(n, j), at(n + 1, j), at(n + 1, j - 1), at(n + 2, j - 1)];
      faces += `<path d="${d([tip, left, foot])}" fill="${tone([tip, left, foot], 0.16)}"/><path d="${d([tip, right, foot])}" fill="${tone([tip, right, foot], -0.16)}"/>`;
      rims += `M${tip.join(' ')}L${left.join(' ')}M${tip.join(' ')}L${right.join(' ')}`;
    }
  }
  const outer = Array.from({ length: 10 }, (_, j) => at(0, j));
  const nums = outer.map(([x, y], j) => html`<g transform="translate(${(x * 1.07).toFixed(1)} ${(y * 1.07).toFixed(1)})"><text class="lb-no" text-anchor="middle" y="9">${j + 1}</text></g>`);
  const ticks = Array.from({ length: 100 }, (_, i) => `M0 ${-R - (i % 10 ? 62 : 56)}V${-R - 70}`).map((p, i) => `<path d="${p}" transform="rotate(${i * 3.6})"/>`).join('');
  return html`<svg class="lb-star" viewBox="-560 -560 1120 1120" aria-hidden="true"><g class="lb-turn">${raw(faces)}<path class="bd-main" d="${rims}" fill="none"/><path class="bd-main" d="${d(outer)}" fill="none"/><g class="lb-ticks">${raw(ticks)}</g>${nums}</g></svg>`;
}
