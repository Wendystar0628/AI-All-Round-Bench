// 「题面与材料」背后右下角的线稿，一题一幅，画这道题的东西。画布 640×480，颜色跟着本题的 --rim 走（见 style.css 的 .dk-*）
import { html, raw } from '../../core/index.js';

const r1 = (v) => Math.round(v * 10) / 10;
const pts = (list) => list.map(([x, y]) => `${r1(x)},${r1(y)}`).join(' ');
const poly = (list, cls) => `<polygon class="${cls}" points="${pts(list)}"/>`;
const line = (list, cls = 'dk-l') => `<polyline class="${cls}" points="${pts(list)}"/>`;
const ring = (x, y, r, cls = 'dk-l') => `<circle class="${cls}" cx="${x}" cy="${y}" r="${r}"/>`;
const range = (n, f) => Array.from({ length: n }, (_, i) => f(i));

/** 等角投影里的一块长方体，(x,y,z) 是底角，k 是一格的大小 */
const iso = (ox, oy, k) => {
  const p = (x, y, z) => [ox + (x - y) * k * 0.866, oy + (x + y) * k * 0.5 - z * k];
  const box = (x, y, z, w, d, h) => [
    poly([p(x, y, z + h), p(x + w, y, z + h), p(x + w, y + d, z + h), p(x, y + d, z + h)], 'dk-w'),
    poly([p(x, y + d, z), p(x + w, y + d, z), p(x + w, y + d, z + h), p(x, y + d, z + h)], 'dk-f'),
    poly([p(x + w, y, z), p(x + w, y + d, z), p(x + w, y + d, z + h), p(x + w, y, z + h)], 'dk-g'),
  ].join('');
  return { p, box };
};

/** 齿轮轮廓 */
function gear(cx, cy, n, m, cls) {
  const R = (n * m) / 2;
  const out = range(n, (i) => {
    const a = (i / n) * Math.PI * 2;
    const at = (da, r) => [cx + Math.cos(a + (da / n) * Math.PI) * r, cy + Math.sin(a + (da / n) * Math.PI) * r];
    return [at(-0.62, R - 1.15 * m), at(-0.26, R + m), at(0.26, R + m), at(0.62, R - 1.15 * m)];
  }).flat();
  return `<g class="${cls}" style="transform-origin:${cx}px ${cy}px">${poly(out, 'dk-w')}${ring(cx, cy, r1(R * 0.74))}${range(6, (i) => {
    const a = (i / 6) * Math.PI * 2;
    return ring(r1(cx + Math.cos(a) * R * 0.5), r1(cy + Math.sin(a) * R * 0.5), r1(R * 0.13), 'dk-f');
  }).join('')}${ring(cx, cy, r1(R * 0.2), 'dk-g')}</g>`;
}

const draw = {
  // 跑道弯道和跨栏
  robot() {
    const lanes = range(6, (i) => `<path class="${i % 5 ? 'dk-l' : 'dk-m'}" d="M-1300 ${470 - i * 46}H-100C240 ${470 - i * 46} ${470 - i * 22} ${400 - i * 40} ${660} ${150 - i * 54}"/>`).join('');
    const bar = (x, y, s, a) => `<g transform="translate(${x} ${y}) rotate(${a}) scale(${s})"><path class="dk-m" d="M-46 0V-74M46 0V-74M-46 0h24M46 0h24"/><path class="dk-w" d="M-56 -92H56V-66H-56Z"/><path class="dk-g" d="M-56 -92h22v26h-22zM-11 -92h22v26h-22zM34 -92h22v26H34z"/></g>`;
    return `<path class="dk-f" d="M-1300 470H-100C240 470 470 400 660 150V-120C450 160 240 240 -100 240H-1300Z"/>${lanes}${bar(196, 420, 0.8, -3)}${bar(360, 356, 0.9, -8)}${bar(516, 238, 1, -14)}`;
  },
  // 一件异形零件：多面体一节节接成，弯出一个孔，伸出一条支臂
  nphard() {
    const knot = (cx, cy, R, k) => {
      const n = 7;
      const out = range(n, (i) => [cx + Math.cos((i / n) * 6.2832 + k) * R * (0.86 + 0.14 * Math.sin(i * 2.7 + k * 3)), cy + Math.sin((i / n) * 6.2832 + k) * R * (0.86 + 0.14 * Math.cos(i * 3.1 + k))]);
      const top = [cx - R * 0.16, cy - R * 0.24];
      return range(n, (i) => {
        const [ax, ay] = out[i], [bx, by] = out[(i + 1) % n];
        const lit = (ax + bx) / 2 - cx + ((ay + by) / 2 - cy) * 1.4;
        return poly([out[i], out[(i + 1) % n], top], lit < -R * 0.5 ? 'dk-w' : lit < R * 0.7 ? 'dk-f' : 'dk-g');
      }).join('');
    };
    const loop = range(8, (i) => [392 + Math.cos(i * 0.72 + 0.9) * 112, 280 + Math.sin(i * 0.72 + 0.9) * 104, 60 + 7 * Math.sin(i * 2)]);
    const arm = [[506, 214, 56], [560, 146, 52], [604, 72, 48], [668, 34, 44]];
    const small = [[92, 440, 42], [142, 398, 40], [198, 404, 38], [40, 398, 34]];
    const draw = (list, k) => list.map(([x, y, R], i) => knot(x, y, R, i * 1.3 + k)).join('');
    return `<g class="dk-sway is-back">${draw(small, 2)}</g><g class="dk-sway">${draw(arm.reverse(), 1)}${draw(loop, 0)}</g>`;
  },
  // 仓库地面和箱子
  planning() {
    const { p, box } = iso(360, 92, 58);
    const grid = range(8, (i) => line([p(i, 0, 0), p(i, 7, 0)]) + line([p(0, i, 0), p(7, i, 0)])).join('');
    const goal = (x, y) => poly([p(x + 0.14, y + 0.14, 0), p(x + 0.86, y + 0.14, 0), p(x + 0.86, y + 0.86, 0), p(x + 0.14, y + 0.86, 0)], 'dk-m');
    return `${grid}${box(0, 0, 0, 7, 0.5, 0.7)}${box(0, 0.5, 0, 0.5, 5, 0.7)}${goal(1, 2)}${goal(1, 3)}${box(3.08, 1.08, 0, 0.84, 0.84, 0.84)}${box(2.08, 3.08, 0, 0.84, 0.84, 0.84)}${box(5.08, 4.08, 0, 0.84, 0.84, 0.84)}`;
  },
  // 一圈机位对着同一个框架
  spatial() {
    const cx = 380, cy = 250;
    const { p } = iso(cx, cy + 20, 62);
    const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    const frame = [0, 1.7].map((z) => poly(c.map(([x, y]) => p(x, y, z)), 'dk-e')).join('') + c.map(([x, y]) => line([p(x, y, 0), p(x, y, 1.7)], 'dk-m')).join('');
    const cam = range(9, (i) => {
      const a = (i / 9) * 6.2832 + 0.3;
      const x = cx + Math.cos(a) * 250, y = cy + Math.sin(a) * 158;
      const w = Math.atan2(cy - y, cx - x) * 57.3;
      return `<path class="dk-l" d="M${r1(x)} ${r1(y)}L${r1(cx + Math.cos(a) * 88)} ${r1(cy + Math.sin(a) * 56)}" stroke-dasharray="3 7"/><g transform="translate(${r1(x)} ${r1(y)}) rotate(${r1(w)})"><path class="dk-w" d="M-26 -14H4V14H-26Z"/><path class="dk-g" d="M4 -6L18 -13V13L4 6Z"/></g>`;
    }).join('');
    return `<ellipse class="dk-l" cx="${cx}" cy="${cy}" rx="250" ry="158"/><ellipse class="dk-l" cx="${cx}" cy="${cy}" rx="300" ry="196"/>${cam}${frame}`;
  },
  // 一对啮合的齿轮
  mechanical() {
    return `<g class="dk-gears">${gear(420, 236, 30, 12, 'dk-spin')}${gear(162, 346, 16, 12.4, 'dk-spin is-counter')}</g><path class="dk-c" d="M420 10V470M190 236H650M162 210V480M30 346H300"/>`;
  },
  // 三相电流
  electronics() {
    const wave = (shift, cls, amp = 92) => line(range(81, (i) => [i * 8.4 - 10, 268 + Math.sin(i * 0.157 + shift) * amp + Math.sin(i * 2.9) * 3]), cls);
    return `${range(9, (i) => line([[i * 84 - 20, 120], [i * 84 - 20, 420]])).join('')}${range(5, (i) => line([[-20, 148 + i * 60], [660, 148 + i * 60]])).join('')}${wave(0, 'dk-m is-1')}${wave(2.094, 'dk-m is-2')}${wave(4.189, 'dk-m is-3')}`;
  },
  // 缓存分层：越往下越大、越远
  systems() {
    const { box } = iso(380, 150, 46);
    return [[0, 0, 7, 7], [1, 1.4, 5, 5], [2, 2.8, 3, 3], [2.75, 4.2, 1.5, 1.5]].map(([o, z, w, d], k) => box(o, o, z, w, d, 0.34) + (k < 3 ? '' : '')).join('') + `<path class="dk-c" d="M380 30V470"/>`;
  },
  // 棋盘一角
  game() {
    const p = (x, y) => {
      const k = 1 / (1 + y * 0.075);
      return [330 + (x - 5) * 78 * k * 1.1 + y * 16, 470 - y * 62 * k];
    };
    const stone = (x, y, cls) => {
      const [a, b] = p(x, y), k = 1 / (1 + y * 0.075);
      return `<ellipse class="dk-g" cx="${r1(a + 5)}" cy="${r1(b + 6)}" rx="${r1(39 * k)}" ry="${r1(23 * k)}"/><ellipse class="${cls}" cx="${r1(a)}" cy="${r1(b - 5)}" rx="${r1(38 * k)}" ry="${r1(24 * k)}"/>`;
    };
    return `${poly([p(-1, -0.6), p(10.6, -0.6), p(10.6, 9.6), p(-1, 9.6)], 'dk-f')}${range(11, (i) => line([p(i, 0), p(i, 9)])).join('')}${range(10, (i) => line([p(0, i), p(10, i)])).join('')}${[[7, 7, 1], [8, 6, 0], [4, 5, 1], [5, 5, 0], [7, 4, 1], [6, 3, 0], [3, 3, 1], [5, 2, 0], [8, 2, 1]].map(([x, y, b]) => stone(x, y, b ? 'dk-n' : 'dk-w')).join('')}`;
  },
  // 两艘艇绕标
  arena() {
    const boat = (x, y, a) => `<g transform="translate(${x} ${y}) rotate(${a})"><path class="dk-w" d="M46 0C30 -17 -10 -20 -40 -16V16C-10 20 30 17 46 0Z"/><path class="dk-g" d="M8 -9H-22V9H8Q15 0 8 -9Z"/></g>`;
    return `<path class="dk-f" d="M660 40C520 70 560 190 470 230S250 250 200 340 60 470 -10 480H660Z"/>${range(4, (i) => `<path class="dk-l" d="M660 ${84 + i * 34}C540 ${100 + i * 34} 580 ${220 + i * 26} 480 ${262 + i * 28}S${270 + i * 18} ${290 + i * 24} ${230 + i * 20} ${372 + i * 22} ${110 + i * 30} 480 ${60 + i * 30} 490"/>`).join('')}<path class="dk-m" d="M620 170C500 180 560 300 440 320S330 300 250 420" stroke-dasharray="10 9"/>${boat(560, 214, 118)}${boat(388, 328, 176)}${ring(512, 316, 13, 'dk-g')}${ring(512, 316, 24)}${ring(300, 306, 13, 'dk-g')}${ring(300, 306, 24)}`;
  },
  // 证明树：底下是公理，往上推出要证的命题
  math() {
    const rows = [[1, 40], [2, 108], [4, 186], [6, 272], [9, 366]];
    const at = rows.map(([n, y]) => range(n, (i) => [390 + (i - (n - 1) / 2) * (n > 6 ? 72 : n > 4 ? 92 : 112), y]));
    const links = at.slice(1).flatMap((row, k) => row.flatMap((a, i) => {
      const up = at[k];
      const j = Math.min(up.length - 1, Math.round((i / Math.max(1, row.length - 1)) * (up.length - 1)));
      return [j, i % 2 && j + 1 < up.length ? j + 1 : -1].filter((x) => x >= 0).map((x) => `<path class="dk-l" d="M${r1(a[0])} ${a[1]}V${a[1] - 30}H${r1(up[x][0])}V${up[x][1] + 15}"/>`);
    })).join('');
    return `${links}${at.flatMap((row, k) => row.map(([x, y], i) => `<rect class="${k ? ['dk-w', 'dk-f', 'dk-w'][(i + k) % 3] : 'dk-n'}" x="${r1(x - 28)}" y="${y - 15}" width="56" height="30"/>`)).join('')}<path class="dk-m" d="M60 400H660"/>`;
  },
};

export const deco = (task) => html`<svg class="deco is-${task.slug}" viewBox="0 0 640 480" aria-hidden="true">${raw(draw[task.slug]())}</svg>`;
