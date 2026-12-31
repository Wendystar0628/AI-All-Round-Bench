// 本页背景：大小不一的刻度圆环，慢慢漂。十圈限时的钟面压在上面
import { html, raw } from '../../core/index.js';

const ring = (cx, cy, r, { n = 60, long = 5, main = 'bd-line', w = 14 } = {}) => {
  let s = `<circle class="${main}" cx="${cx}" cy="${cy}" r="${r}"/><circle class="bd-line" cx="${cx}" cy="${cy}" r="${r - w - 10}"/>`;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const q = r - (i % long ? w * 0.5 : w);
    s += `<path class="bd-line" d="M${(cx + r * Math.cos(a)).toFixed(1)} ${(cy + r * Math.sin(a)).toFixed(1)}L${(cx + q * Math.cos(a)).toFixed(1)} ${(cy + q * Math.sin(a)).toFixed(1)}"/>`;
  }
  return s;
};
const wedge = (cx, cy, r0, r1, a0, a1) => {
  const p = (r, a) => `${(cx + r * Math.cos(a)).toFixed(1)} ${(cy + r * Math.sin(a)).toFixed(1)}`;
  return `<path class="bd-face" d="M${p(r1, a0)}A${r1} ${r1} 0 0 1 ${p(r1, a1)}L${p(r0, a1)}A${r0} ${r0} 0 0 0 ${p(r0, a0)}Z"/>`;
};
const sheet = (inner) => html`<svg viewBox="0 0 1920 900" preserveAspectRatio="xMidYMin slice">${raw(inner)}</svg>`;

export const orbits = () => [
  { depth: 0.2, drift: [20, 14, 44], fade: 'bottom', art: sheet(wedge(1420, 330, 372, 520, -0.5, 0.9) + wedge(1420, 330, 372, 520, 2.2, 3.1) + ring(1420, 330, 520, { n: 120, w: 18, main: 'bd-main' }) + ring(1420, 330, 372, { n: 72 })) },
  { depth: 0.6, drift: [-18, 10, 32], fade: 'bottom', art: sheet(wedge(150, 640, 90, 170, -1.6, -0.2) + ring(150, 640, 170, { n: 48, main: 'bd-accent' }) + ring(830, 60, 96, { n: 36, w: 9 })) },
];
