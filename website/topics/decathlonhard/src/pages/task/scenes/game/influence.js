// 背景：远处一盘放大的棋。浅蓝的等高色带是势力范围，新的一手落下时慢慢改变形状，上面是棋盘格线和一枚枚淡色的大棋子
import { clamp, inOut } from '../draw.js';

const D = 172, X0 = 62, Y0 = 34, STEP = 34, L = -340, T = -80, W = 64, H = 38;
const MOVES = [[9, 1, 1], [6, 1, -1], [7, 3, 1], [8, 2, -1], [7, 0, 1], [10, 2, -1], [5, 1, 1], [8, 0, -1], [7, 1, 1], [10, 3, -1], [10, 1, 1], [6, 0, -1], [9, 0, 1], [7, 2, -1], [5, 0, 1], [9, 2, -1]].map(([c, r, v]) => [c - 3, r, v]), EVERY = 1.9, KEEP = 9;
const LEVELS = [-0.5, -0.24, 0.02, 0.28, 0.54], TINT = ['#cfdef7', '#d8e4f9', '#e1eafa', '#e9f0fc', '#f0f5fe', '#f8fbff'];

export const art = () => {
  let grid = '';
  for (let i = -3; i < 13; i++) grid += `M${X0 + i * D} -90V1200`;
  for (let i = 0; i < 7; i++) grid += `M-600 ${Y0 + i * D}H2100`;
  const shade = (id, a, b, c) => `<radialGradient id="${id}" cx=".4" cy=".34" r=".68"><stop offset="0" stop-color="${a}"/><stop offset=".62" stop-color="${b}"/><stop offset="1" stop-color="${c}"/></radialGradient>`;
  return `<defs>${shade('gm-w', '#fff', '#f6f9fe', '#d6e2f7')}${shade('gm-b', '#d2dff8', '#c3d4f4', '#b0c5ee')}</defs><rect x="-1200" y="-90" width="3840" height="1300" fill="${TINT[0]}"/>${LEVELS.map((_, i) => `<path data-n="band" fill="${TINT[i + 1]}" fill-rule="evenodd" stroke="#c3d3f1" stroke-width="1.3"/>`).join('')}<path d="${grid}" stroke="#a9bee9" stroke-width="1.2" fill="none" opacity=".55"/>${MOVES.map(([c, r, v]) => `<g data-n="stone" style="transform-origin:${X0 + c * D}px ${Y0 + r * D}px"><circle cx="${X0 + c * D + 5}" cy="${Y0 + r * D + 12}" r="77" fill="#7f9cdb" opacity=".12"/><circle cx="${X0 + c * D}" cy="${Y0 + r * D}" r="75" fill="url(#gm-${v > 0 ? 'w' : 'b'})"/></g>`).join('')}`;
};
export function influence(svg) {
  const bands = svg.querySelectorAll('[data-n="band"]'), stones = svg.querySelectorAll('[data-n="stone"]'), cycle = MOVES.length * EVERY, field = new Float32Array((W + 1) * (H + 1));
  return (at) => {
    const now = MOVES.map((_, i) => (((at + 40 - i * EVERY) % cycle) + cycle) % cycle), w = now.map((a) => inOut(clamp(a / 1.5)) * (1 - inOut(clamp((a - KEEP * EVERY) / 1.5))));
    for (let r = 0, n = 0; r <= H; r++) for (let c = 0; c <= W; c++, n++) {
      let f = 0;
      for (let i = 0; i < w.length; i++) if (w[i]) { const dx = (c * STEP + L - X0 - MOVES[i][0] * D) / 215, dy = (r * STEP + T - Y0 - MOVES[i][1] * D) / 215; f += w[i] * MOVES[i][2] * Math.exp(-(dx * dx + dy * dy)); }
      field[n] = r && c && r < H && c < W ? f : -9;
    }
    LEVELS.forEach((v, i) => bands[i].setAttribute('d', rings(field, v)));
    stones.forEach((n, i) => {
      const k = clamp(now[i] / 0.5), off = clamp((now[i] - KEEP * EVERY) / 1.2);
      n.style.opacity = 0.6 * k * (1 - off);
      n.style.transform = k < 1 ? `scale(${1 + 0.22 * (1 - k) ** 2})` : '';
    });
  };
}
// 场等于 v 的几圈等高线，连成平滑的闭合曲线
function rings(f, v) {
  const point = new Map(), link = new Map(), key = (c, r, down) => (r * (W + 1) + c) * 2 + down, tie = (a, b) => (link.has(a) ? link.get(a).push(b) : link.set(a, [b]));
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
    const n = r * (W + 1) + c, q = [f[n] - v, f[n + 1] - v, f[n + W + 2] - v, f[n + W + 1] - v], cut = [];
    if (q.every((a) => a >= 0) || q.every((a) => a < 0)) continue;
    for (let i = 0; i < 4; i++) {
      const a = q[i], b = q[(i + 1) % 4];
      if (a >= 0 === b >= 0) continue;
      const k = a / (a - b), id = [key(c, r, 0), key(c + 1, r, 1), key(c, r + 1, 0), key(c, r, 1)][i], [x, y] = [[c + k, r], [c + 1, r + k], [c + 1 - k, r + 1], [c, r + 1 - k]][i];
      point.set(id, [x * STEP + L, y * STEP + T]);
      cut.push(id);
    }
    for (let i = 0; i < cut.length; i += 2) tie(cut[i], cut[i + 1]), tie(cut[i + 1], cut[i]);
  }
  const seen = new Set(), half = (a, b) => `${((a[0] + b[0]) / 2).toFixed(1)} ${((a[1] + b[1]) / 2).toFixed(1)}`;
  let d = '';
  for (const start of link.keys()) {
    if (seen.has(start)) continue;
    const loop = [];
    for (let at = start; at !== undefined; at = link.get(at).find((n) => !seen.has(n))) seen.add(at), loop.push(point.get(at));
    d += `M${half(loop.at(-1), loop[0])}${loop.map((p, i) => `Q${p[0].toFixed(1)} ${p[1].toFixed(1)} ${half(p, loop[(i + 1) % loop.length])}`).join('')}Z`;
  }
  return d;
}
