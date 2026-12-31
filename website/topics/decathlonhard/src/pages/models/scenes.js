// 十个领域各自的底：分题详情和开销拼图共用。颜色和线条取自这个领域本来的样子，实物的图在 assets/models/
import { html, raw } from '../../core/index.js';

const lines = (d, c, w = 1.5, more = '') => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" ${more}/>`;
const range = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join('');
const ring = (x, y, r, c, w = 1.5, more = '') => `<circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="${c}" stroke-width="${w}" ${more}/>`;

/** 齿轮轮廓，齿顶窄、齿根宽 */
function gear(n, r) {
  const p = (Math.PI * 2) / n;
  const m = (2 * r) / n;
  const at = (q, a) => `${(q * Math.cos(a)).toFixed(1)} ${(q * Math.sin(a)).toFixed(1)}`;
  return `M${range(n, (i) => `${i ? 'L' : ''}${[[r - m * 1.1, -0.33], [r, -0.24], [r + m, -0.12], [r + m, 0.12], [r, 0.24], [r - m * 1.1, 0.33]].map(([q, k]) => at(q, (i + k) * p)).join('L')}`)}Z`;
}

const ART = {
  // 跑道的分道线和道次
  robot: ['#f59384', range(7, (i) => lines(`M${-160 + i * 96} 300L${70 + i * 52} 0`, '#fff', 3, 'opacity=".75"')) + range(5, (i) => `<text x="${-62 + i * 96}" y="284" transform="skewX(-14)" transform-origin="${-62 + i * 96} 284" font-size="44" fill="#fff" opacity=".6" font-weight="700" font-style="italic">${i + 1}</text>`)],
  // 互相嵌合的多面体
  nphard: ['#d8eff8', ['0 210L60 170L118 196L108 262L40 300H0Z', '118 196L176 160L232 188L226 250L160 276L108 262Z', '232 188L290 140L352 166L350 236L286 262L226 250Z', '352 166L400 128V262L350 236Z', '290 140L300 74L362 46L400 70V128L352 166Z', '160 276L226 250L286 262L280 300H150Z'].map((d, i) => `<path d="M${d}" fill="${['#bfe3ef', '#cdebe6', '#b9dcf2', '#d5efd9', '#c6e6f3', '#c1e7e0'][i]}" stroke="#fff" stroke-width="3" stroke-linejoin="round"/>`).join('') + lines('M118 196L150 220L108 262M150 220L226 250M290 140L304 200L350 236M304 200L226 250', '#fff', 1.5)],
  // 推箱子的地砖和目标点
  planning: ['#c3ecdd', range(9, (i) => range(7, (j) => ((i + j) % 2 ? `<rect x="${i * 46 - 8}" y="${j * 46 - 6}" width="46" height="46" fill="#d6f4ea"/>` : ''))) + [[61, 63], [337, 109], [291, 247]].map(([x, y]) => ring(x, y, 11, '#55b9e8', 4)).join('')],
  // 三视图的投影线
  spatial: ['#e2e8f2', lines('M0 86H400M0 214H400M96 0V300M312 0V300', '#b4c1d6', 1.2, 'stroke-dasharray="18 5 4 5"') + ring(312, 86, 62, '#b4c1d6') + ring(312, 86, 40, '#c4cfe0') + ring(312, 86, 12, '#b4c1d6') + lines('M96 24H250V148H96ZM130 24V148M214 24V148', '#c4cfe0')],
  // 啮合的齿轮
  mechanical: ['#cfdef0', `<g transform="translate(330 60)"><path d="${gear(36, 120)}" fill="#c1d4ec" stroke="#93b0d6" stroke-width="1.5"/>${ring(0, 0, 84, '#a9c1e0')}${ring(0, 0, 34, '#93b0d6')}</g><g transform="translate(182 172)"><path d="${gear(20, 66)}" fill="#dbe7f6" stroke="#93b0d6" stroke-width="1.5"/>${ring(0, 0, 22, '#93b0d6')}</g>` + lines('M0 172H400M182 40V300', '#a9c1e0', 1.2, 'stroke-dasharray="18 5 4 5"')],
  // 铜皮和过孔
  electronics: ['#cfecdb', lines('M0 60H86L130 104H250M0 92H70L118 140H190M400 210H318L270 258H120M400 242H330L296 276H60M250 0V40L292 82H400', '#eab383', 7, 'stroke-linejoin="round"') + [[250, 104], [190, 140], [120, 258], [60, 276]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="10" fill="#cfecdb" stroke="#dd975a" stroke-width="6"/>`).join('')],
  // 机器码
  systems: ['#263a66', range(9, (r) => range(4, (q) => `<text x="${14 + q * 102}" y="${30 + r * 34}" font-family="Mono, monospace" font-size="17" fill="${['#8f7bea', '#3fb7ad', '#e09a5c'][(r + q) % 3]}" opacity=".62">${['ff 01 01 13', '00 11 34 23', '00 05 27 83', '00 55 05 13', '00 b5 05 33', '00 81 30 83', '01 01 01 13', '00 00 80 67'][(r * 3 + q * 5) % 8]}</text>`))],
  // 棋盘线和星位
  game: ['#f6e6c6', range(10, (i) => lines(`M${8 + i * 44} 0V300`, '#d3b27c', 1.5) + (i < 7 ? lines(`M0 ${18 + i * 44}H400`, '#d3b27c', 1.5) : '')) + [[96, 62], [360, 62], [96, 194], [360, 194]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="5" fill="#b98f51"/>`).join('')],
  // 两色领地，边界参差
  arena: ['#a4d6fb', range(9, (i) => range(7, (j) => { const o = i + ((j * 7) % 3) * 0.7 > 4.6; const d = (i * 5 + j * 3) % 4 === 0; return `<rect x="${i * 46 - 6}" y="${j * 46 - 8}" width="44.5" height="44.5" fill="${o ? (d ? '#ffb27d' : '#ffc99f') : d ? '#8ac9f7' : '#a9d9fb'}"/>`; })), ],
  // 双曲平面的测地线
  math: ['#e6e1fa', `<g transform="translate(300 150)">${ring(0, 0, 180, '#b3a6ea')}${range(8, (i) => { const a = (i * Math.PI) / 4; const h = 0.62; const [x1, y1, x2, y2] = [a - h, a + h].flatMap((q) => [180 * Math.cos(q), 180 * Math.sin(q)]).map((v) => v.toFixed(1)); const r = (180 * Math.tan(h)).toFixed(1); return lines(`M${x1} ${y1}A${r} ${r} 0 0 0 ${x2} ${y2}`, '#c0b5ee') + (() => { const k = 0.3; const b = a + Math.PI / 8; const [p, q, u, v] = [b - k, b + k].flatMap((w) => [180 * Math.cos(w), 180 * Math.sin(w)]).map((w) => w.toFixed(1)); const s = (180 * Math.tan(k)).toFixed(1); return lines(`M${p} ${q}A${s} ${s} 0 0 0 ${u} ${v}`, '#cdc4f2'); })(); })}</g>`],
};

export const ground = (slug) => html`<svg class="mp-ground" viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true" style="background:${ART[slug][0]}">${raw(ART[slug][1])}</svg>`;
export const groundColor = (slug) => ART[slug][0];

// 小图的宽高，文件本身的像素
const SIZE = { robot: [238, 280], nphard: [201, 280], planning: [280, 206], spatial: [280, 278], mechanical: [280, 201], electronics: [280, 243], systems: [280, 156], game: [280, 190], arena: [280, 177], math: [256, 280] };
/** 小图，只在 page.js 里用，构建时由 Vite 换成带指纹的地址 */
export function prop(slug, { lazy = false, className = '' } = {}) {
  const [w, h] = SIZE[slug];
  return html`<img class="mp-prop ${className}" src="/src/assets/models/${slug}.webp" width="${w}" height="${h}" alt=""${lazy ? raw(' loading="lazy"') : ''} decoding="async">`;
}
/** 分题详情里的大图 */
const LARGE = { game: ['models/game-full', 760, 517], arena: ['models/arena-full', 760, 482], robot: ['tasks/robot', 581, 684], nphard: ['tasks/nphard', 777, 1080], planning: ['tasks/planning', 1080, 795], spatial: ['tasks/spatial', 476, 473], mechanical: ['tasks/mechanical', 1080, 776], electronics: ['tasks/electronics', 1080, 493], systems: ['tasks/systems', 973, 1080], math: ['tasks/math', 1080, 945] };
export function photo(slug) {
  const [file, w, h] = LARGE[slug];
  return html`<img class="mp-photo is-${slug}" src="/src/assets/${file}.webp" width="${w}" height="${h}" alt="" loading="lazy" decoding="async">`;
}
