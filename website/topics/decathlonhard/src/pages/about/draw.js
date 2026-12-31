// 本页各处的小图。都是 SVG 字符串，page.js 生成时画好；会动的只有时间线（main.js）
import { html, raw, t } from '../../core/index.js';
import { ALL, SPAN, START, STOP } from './line.js';

const N = '#1d2c4e';
const N2 = '#2b3e68';
const B = '#7aa7ec';
const B2 = '#4f80d0';
const P = '#dce8fa';
const P2 = '#c0d5f7';
const L = '#a3b3cf';
const CORAL = '#f4a6b4';
const range = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join('');
const poly = (p, fill, more = '') => `<path d="M${p.map((q) => q.map((v) => +v.toFixed(1)).join(' ')).join('L')}Z" fill="${fill}" ${more}/>`;
const rect = (x, y, w, h, fill, more = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" ${more}/>`;
const line = (d, c = N, w = 2, more = '') => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" ${more}/>`;
const disc = (x, y, r, fill, more = '') => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" ${more}/>`;
/** 有台面和右侧面的方块 */
const box = (x, y, w, h, d, [front, top, side]) => poly([[x, y], [x + d, y - d * 0.7], [x + w + d, y - d * 0.7], [x + w, y]], top) + poly([[x + w, y], [x + w + d, y - d * 0.7], [x + w + d, y + h - d * 0.7], [x + w, y + h]], side) + rect(x, y, w, h, front);
const PAPER = ['#fff', '#f3f7fe', '#b7cbeb'];
const NAVY = [N, '#4d6394', '#121c36'];
const BLUE = [B, '#a9c7f6', B2];
/** 一张写了字的纸 */
const sheet = (x, y, w = 26, h = 34) => rect(x + 3, y + 3, w, h, 'rgb(29 44 78 / .16)') + rect(x, y, w, h, '#fff', `stroke="${N}" stroke-width="1.6"`) + range(4, (i) => line(`M${x + 5} ${y + 8 + i * 6}H${x + w - (i === 3 ? 12 : 5)}`, B, 1.8));
const svg = (w, h, inner, left) => html`<svg class="ab-art" viewBox="0 0 ${w} ${h}"${left && raw(' preserveAspectRatio="xMinYMid"')} aria-hidden="true">${raw(inner)}</svg>`;

/* ---------- 一次测试的时间线：三段首尾相接，合成一把尺 ---------- */

const Y = 158; // 尺面
const ems = (s) => [...s].reduce((w, c) => w + (c > '\u2e7f' ? 1 : 0.56), 0);
/** 插在尺上的旗：旗面写名目 */
const flag = (x, top, text, cls = '') => {
  const w = ems(text) * 17 + 34;
  return `<g class="${cls}">${line(`M${x} ${Y}V${top}`, N, 2.4)}<path d="M${x} ${top}H${x + w}L${x + w - 11} ${top + 16}L${x + w} ${top + 32}H${x}Z" fill="${N}"/><text class="ab-flag" x="${x + 12}" y="${top + 22}">${text}</text></g>`;
};
/** 尺的一段。from 是这一段左端在整把尺上的位置，x0 是它在图里的横坐标 */
function ruler(from, len, x0, { first, last } = {}) {
  let s = rect(x0, Y, len, 24, P) + `<rect class="ab-gone" x="${x0}" y="${Y}" width="${len}" height="24" fill="${N2}"/>`;
  s += poly([[x0, Y], [x0 + 10, Y - 7], [x0 + len + (last ? 10 : 0), Y - 7], [x0 + len, Y]], '#f3f7fe');
  if (first) s += poly([[x0, Y], [x0 + 10, Y - 7], [x0 + 10, Y]], '#f3f7fe');
  if (last) s += poly([[x0 + len, Y], [x0 + len + 10, Y - 7], [x0 + len + 10, Y + 17], [x0 + len, Y + 24]], '#b7cbeb');
  for (let i = 0; i <= 24; i++) {
    const u = (ALL * i) / 24 - from;
    if (u < -0.01 || u > len + 0.01) continue;
    const mark = { 0: 0, 8: 1 / 3, 12: 1 / 2, 16: 2 / 3, 24: 1 }[i];
    s += line(`M${(x0 + u).toFixed(1)} ${Y + 24}v${mark === undefined ? -8 : 7}`, mark === undefined ? L : N, 1.4);
    if (mark !== undefined) s += `<text class="ab-min" x="${(x0 + u).toFixed(1)}" y="${Y + 48}" text-anchor="middle" data-at="${mark}">${Math.round(180 * mark)}</text>`;
  }
  return s + `<g class="ab-paper">${sheet(-13, Y - 41)}</g>`;
}

export function run() {
  const k = (s) => t(`about.run.${s}`);
  const a = ruler(0, SPAN[0], START, { first: true }) + flag(START, 20, k('start')) + `<g transform="translate(${START + 14} 62)">${rect(3, 3, 104, 52, 'rgb(29 44 78 / .14)')}${rect(0, 0, 104, 52, '#fff', `stroke="${L}" stroke-width="1"`)}${rect(0, 0, 104, 3, B)}${line('M12 16L19 22L12 28', N, 2.4)}${line('M26 22H88M12 38H72', B, 3)}${rect(76, 33, 8, 10, N, 'class="ab-caret"')}</g>`;
  const h = ALL / 2 - SPAN[0];
  const s = STOP - SPAN[0];
  const b = ruler(SPAN[0], SPAN[1], 0) + flag(h, 20, k('half'))
    + `<g transform="translate(${h + 34} 56)">${line('M-34 0H8', N, 2.4)}<g class="ab-bell">${line('M0 0V8', N, 2.4)}<path d="M0 6C13 6 17 16 18 28C19 36 22 40 26 44H-26C-22 40 -19 36 -18 28C-17 16 -13 6 0 6Z" fill="#ffd95a" stroke="${N}" stroke-width="2"/><path d="M-10 14C-13 20 -13 28 -15 37" fill="none" stroke="#fff3c0" stroke-width="3"/>${disc(0, 49, 6, N)}</g></g>`
    + `<g transform="translate(${s} 92)"><path class="ab-again" d="M-22 -17A28 28 0 1 1 -28 6" fill="none" stroke="${B2}" stroke-width="5"/><path class="ab-again-tip" d="M-37 8L-19 8L-29 -6Z" fill="${B2}"/><g class="ab-stop">${disc(0, 0, 15, '#fff', `stroke="${N}" stroke-width="2"`)}${rect(-6, -7, 4.4, 14, N)}${rect(1.8, -7, 4.4, 14, N)}</g></g><text class="ab-note" x="${s}" y="42" text-anchor="middle">${k('back')}</text>`;
  const g = SPAN[2];
  const c = ruler(SPAN[0] + SPAN[1], g, 0, { last: true })
    + line(`M${g - 17} ${Y}V20M${g + 17} ${Y - 7}V20`, L, 1.6)
    + range(9, (i) => line(`M${g - 17} ${52 + i * 12}h6`, L, 1.2))
    + `<g class="ab-gate">${box(g - 23, 112, 46, 40, 9, ['#fff', '#f3f7fe', '#b7cbeb'])}${rect(g - 23, 148, 46, 4, B)}${line(`M${g - 9} 130L${g - 2} 137L${g + 10} 123`, N, 3)}</g>`
    + `<g transform="translate(${g - 17} 0)"><path d="M0 20H-${(ems(k('end')) * 17 + 26).toFixed(0)}l10 16l-10 16H0Z" fill="${N}"/><text class="ab-flag" x="-12" y="42" text-anchor="end">${k('end')}</text></g>`
    + line(`M${g + 20} ${Y + 10}H262`, L, 2, 'stroke-dasharray="3 6"')
    + box(246, 74, 78, 108, 13, NAVY)
    + `<path d="M254 134A31 31 0 0 1 316 134Z" fill="#fff"/>${range(11, (i) => { const q = Math.PI * (1 - i / 10); return line(`M${(285 + 31 * Math.cos(q)).toFixed(1)} ${(134 - 31 * Math.sin(q)).toFixed(1)}L${(285 + (i % 5 ? 26 : 22) * Math.cos(q)).toFixed(1)} ${(134 - (i % 5 ? 26 : 22) * Math.sin(q)).toFixed(1)}`, N, 1.4); })}<g class="ab-needle">${line('M285 134V108', B2, 3)}</g>${disc(285, 134, 5, N)}`
    + `${rect(258, 150, 54, 8, '#0f1830')}${rect(262, 166, 46, 5, B)}`
    + `<text class="ab-note" x="291" y="50" text-anchor="middle">${k('score')}</text>`;
  return [svg(300, 214, a), svg(440, 214, b), svg(344, 214, c)];
}

/* ---------- 四条条件 ---------- */

export const alone = () => svg(190, 120, `
${box(46, 34, 100, 74, 22, ['#eaf2fd', '#f8fbff', '#cfe0f8'])}
${rect(58, 44, 76, 50, '#fff', `stroke="${N}" stroke-width="1.8"`)}${rect(58, 44, 76, 8, N)}${line('M66 64L72 69L66 74', N, 2)}${line('M78 69H112M66 84H100', B, 2.6)}
${line('M46 34H146V108H46Z', B2, 1.6)}${line('M46 34L68 18.6H168V92.6L146 108M146 34L168 18.6', B2, 1.6)}
${line('M4 78C14 78 14 92 26 92', N, 3)}${rect(26, 84, 10, 16, N)}${line('M36 88H42M36 96H42', N, 2.4)}
${line('M8 56L22 42M22 56L8 42', CORAL, 4)}`);

export const tool = () => svg(190, 120, `
${rect(9, 21, 118, 90, 'rgb(29 44 78 / .14)')}${rect(4, 16, 118, 90, N)}${rect(4, 16, 118, 14, '#3a4f7e')}${disc(13, 23, 2.6, CORAL)}${disc(22, 23, 2.6, '#ffde57')}${disc(31, 23, 2.6, B)}
${line('M14 44L22 51L14 58', '#ffde57', 3)}${line('M30 51H84', '#dce8fa', 3)}${line('M14 70H100M14 82H78M14 94H92', '#5c74a8', 3)}
${rect(146, 16, 34, 90, '#fff', `stroke="${L}" stroke-width="1"`)}${rect(160, 24, 6, 74, P)}${rect(160, 32, 6, 66, B)}${range(6, (i) => line(`M150 ${26 + i * 14}h6`, L, 1.3))}${box(152, 25, 22, 10, 5, NAVY)}`);

export const machine = () => svg(190, 120, `
${box(20, 22, 58, 90, 20, ['#eef3fb', '#fff', '#c3d2ea'])}${rect(26, 28, 46, 62, N)}
${[44, 74].map((y) => disc(49, y, 13, '#33487a', `stroke="${B}" stroke-width="2"`) + range(6, (i) => line(`M49 ${y}l${(10 * Math.cos((i * Math.PI) / 3)).toFixed(1)} ${(10 * Math.sin((i * Math.PI) / 3)).toFixed(1)}`, B, 2.4)) + disc(49, y, 3, '#fff')).join('')}
${rect(30, 98, 22, 4, B)}${disc(66, 100, 3, '#ffde57')}
${box(108, 66, 74, 34, 9, ['#3a4252', '#59637a', '#262c39'])}${[126, 163].map((x) => disc(x, 83, 13, '#1f2530', 'stroke="#8d99b3" stroke-width="1.5"') + range(7, (i) => line(`M${x} 83l${(10.5 * Math.cos((i * 2 * Math.PI) / 7)).toFixed(1)} ${(10.5 * Math.sin((i * 2 * Math.PI) / 7)).toFixed(1)}`, '#8d99b3', 2)) + disc(x, 83, 3, '#c7d0e2')).join('')}
${rect(118, 100, 48, 7, '#d9a441')}${range(11, (i) => line(`M${121 + i * 4.3} 100v7`, '#7c5a1c', 1))}`);

export const zero = () => svg(190, 120, `
${line('M62 104V14M128 97V14', CORAL, 1.6, 'stroke-dasharray="5 5"')}${range(8, (i) => line(`M62 ${20 + i * 11}h7`, CORAL, 1.3))}
${poly([[22, 104], [36, 94], [182, 94], [168, 104]], '#e6eefb')}${rect(22, 104, 146, 7, N)}
${box(52, 72, 82, 32, 13, PAPER)}${rect(52, 101, 82, 3, '#c4d5f0')}<text class="ab-zero" x="93" y="96" text-anchor="middle">0.00</text>`);

/* ---------- 名次：同分并列，后面跳号 ---------- */

export const ties = () => {
  const cols = [[1, 92], [2, 66], [2, 66], [4, 38]];
  return svg(300, 140, `${poly([[6, 130], [20, 120], [296, 120], [282, 130]], '#dbe6f8')}${cols.map(([n, h], i) => {
    const x = 22 + i * 64;
    return `${box(x, 126 - h, 44, h, 10, n === 2 ? BLUE : PAPER)}<text class="ab-tie" x="${x + 22}" y="${126 - h + 27}" text-anchor="middle" fill="${n === 2 ? '#fff' : N}">${n}</text>`;
  }).join('')}${line('M86 47H194', N, 1.6)}${line('M86 47v6M194 47v6', N, 1.6)}<text class="ab-note" x="140" y="38" text-anchor="middle">${t('about.tie')}</text>`);
};
export const entry = () => svg(300, 140, `${range(10, (i) => { const x = 14 + (i % 5) * 54; const y = 28 + Math.floor(i / 5) * 56; return box(x, y, 38, 34, 8, i < 9 ? PAPER : PAPER) + line(`M${x + 10} ${y + 17}L${x + 17} ${y + 24}L${x + 29} ${y + 10}`, B2, 4); })}`);

/* ---------- 口径：每条一幅算式 ---------- */

const card = (x, y) => `${rect(x + 4, y + 5, 118, 76, 'rgb(29 44 78 / .16)')}${rect(x, y, 118, 76, N)}${rect(x, y + 14, 118, 12, '#0f1830')}${rect(x + 12, y + 33, 20, 14, '#ffde57')}${line(`M${x + 12} ${y + 40}h20M${x + 22} ${y + 33}v14`, '#b98f1c', 1.2)}<text class="ab-card" x="${x + 106}" y="${y + 66}" text-anchor="end">¥ / ${t('about.month')}</text>`;
export const share = () => {
  const k = 9.4;
  return svg(150, 100, `${range(100, (i) => { const r = 9 - Math.floor(i / 10); const c = i % 10; return rect(26 + c * k, 3 + r * k, k - 1.4, k - 1.4, i < 23 ? '#325faf' : '#cddcf5'); })}`);
};
export const plan = () => svg(150, 100, card(14, 10));
export const tokens = () => svg(150, 100, [[16, 62, ['#325faf', '#6d95d8', '#24488a']], [60, 78, ['#9dbdf0', '#c8dcf9', '#7aa0dc']], [104, 40, NAVY]].map(([x, h, c]) => range(Math.round(h / 13), (i) => box(x, 84 - i * 13, 26, 10, 9, c))).join(''));
export const price = () => svg(150, 100, `<path d="M30 14H100L132 50L100 86H30Z" fill="${'#fff'}" stroke="${N}" stroke-width="2.2"/>${disc(112, 50, 6, P, `stroke="${N}" stroke-width="2"`)}<path d="M118 50C132 44 138 30 134 16" fill="none" stroke="${N}" stroke-width="2"/><text class="ab-price" x="66" y="62" text-anchor="middle">$</text>`);
/** 十题的实际作答时长接成一条，故障的几段剪下来不算 */
export const hours = () => {
  const w = [30, 17, 24, 24, 30, 42, 24, 42, 30, 24];
  let x = 10;
  const cut = { 2: 14, 6: 20 };
  let s = '';
  w.forEach((v, i) => {
    s += box(x, 30, v - 2, 26, i === 9 ? 9 : 0, i % 2 ? [N2, '#4d6394', '#121c36'] : [N, '#4d6394', '#121c36']);
    x += v;
    if (cut[i]) {
      s += `<g transform="translate(${x - cut[i] / 2} 70) rotate(${i === 2 ? -8 : 7})">${rect(0, 0, cut[i], 24, '#fdeef1', `stroke="${CORAL}" stroke-width="1.6" stroke-dasharray="4 3"`)}</g>${line(`M${x} 58v10`, CORAL, 1.6, 'stroke-dasharray="3 3"')}`;
    }
  });
  return svg(310, 100, s + line(`M10 20V12H${x}V20`, N, 1.6), true);
};
/** 输入里一部分是缓存，输出里一部分是推理 */
export const parts = () => svg(330, 100, `
${box(8, 34, 160, 40, 10, [B, '#a9c7f6', B2])}${rect(70, 34, 98, 40, '#9dbdf0')}${line('M70 34V74', '#fff', 2)}
${box(218, 34, 98, 40, 10, NAVY)}${rect(264, 34, 52, 40, '#3a4f7e')}${line('M264 34V74', '#fff', 2)}
<text class="ab-part" x="39" y="60" text-anchor="middle" fill="${N}">${t('about.token.in')}</text><text class="ab-part" x="119" y="60" text-anchor="middle" fill="${N}">${t('about.token.cache')}</text>
<text class="ab-part" x="241" y="60" text-anchor="middle" fill="#fff">${t('about.token.out')}</text><text class="ab-part" x="290" y="60" text-anchor="middle" fill="#fff">${t('about.token.think')}</text>
${line('M198 41v20M188 51h20', N, 3)}`, true);

/* ---------- 复测：题面、评分程序、工具装在一只箱子里 ---------- */

export const kit = () => svg(360, 230, `
${poly([[60, 130], [112, 96], [322, 96], [270, 130]], '#cddcf5')}
<g class="ab-kit is-a"><g transform="rotate(-7 120 70)">${rect(78, 22, 84, 108, '#fff', `stroke="${N}" stroke-width="2"`)}${rect(90, 36, 40, 7, N)}${range(6, (i) => line(`M90 ${56 + i * 11}H${i === 5 ? 126 : 150}`, B, 3))}</g></g>
<g class="ab-kit is-b"><g transform="rotate(4 205 60)">${rect(162, 10, 96, 118, N)}${rect(162, 10, 96, 14, '#3a4f7e')}${disc(171, 17, 2.8, CORAL)}${disc(181, 17, 2.8, '#ffde57')}${line('M174 40L183 48L174 56', '#ffde57', 3.4)}${line('M192 48H242M174 70H234M174 84H222M174 98H240', '#8fa6d3', 3.4)}</g></g>
<g class="ab-kit is-c"><g transform="translate(276 66) rotate(32)"><path d="M-9 66V-6A24 24 0 0 1 -14 -44L-14 -24L0 -14L14 -24V-44A24 24 0 0 1 9 -6V66Z" fill="#b9c6dc" stroke="${N}" stroke-width="2"/></g></g>
${rect(60, 130, 210, 84, '#eef4fe')}${poly([[270, 130], [322, 96], [322, 180], [270, 214]], '#b7cbeb')}
${line('M60 130H270V214H60Z', N, 2)}${line('M270 130L322 96V180L270 214', N, 2)}${rect(60, 150, 210, 12, B)}${poly([[270, 150], [322, 116], [322, 128], [270, 162]], B2)}
${rect(147, 140, 36, 32, '#ffde57', `stroke="${N}" stroke-width="2"`)}${line('M157 156L163 162L174 149', N, 3)}`);
