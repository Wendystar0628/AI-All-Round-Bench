// 首屏的场景：十件实物和题名同处一片场地。坐标以 1600×740 的场地为准，x、y 是左上角，w 是宽，z 是前后（题名在 50），
// d 是随指针移动的幅度，at 是引线从实物哪一点出来（百分比）。窄屏另有一套位置，写在 style.css。
import { attrs, html, links, pick, raw, t } from '../../core/index.js';
import { engrave, splitTitle } from '../../ui/index.js';

const src = (name) => `/src/assets/home/${name}.webp`;
const img = (name, w, h, more = '') => html`<img src="${src(name)}" width="${w}" height="${h}" alt="" decoding="async"${raw(more)}>`;

/* ---------- 透明容器：按影片同一台镜头算出八个角 ---------- */
const CAM = [[4.838915, -2.66491, 0, -173.920423], [0.709507, 1.288316, 4.167448, -668.254458], [0, 0, 0, 0], [0.454907, 0.826016, -0.332801, 773.462456]];
const spot = (x, y, z) => {
  const [a, b, , w] = CAM.map((r) => r[0] * x + r[1] * y + r[2] * z + r[3]);
  return [(a / w + 1) * 600 - 150, (1 - b / w) * 750 - 110].map((v) => +v.toFixed(1));
};
const FOOT = [[0, 0], [160, 0], [160, 160], [0, 160]];
const floor = FOOT.map((c) => spot(...c, 0));
const top = FOOT.map((c) => spot(...c, 262));
const p = (...list) => list.map((v) => v.join()).join(' ');
const mid = (a, b, k) => a.map((v, i) => +(v + (b[i] - v) * k).toFixed(1));
const shine = (i, j, a, b, c, d) => p(mid(floor[i], floor[j], a), mid(floor[i], floor[j], b), mid(top[i], top[j], c), mid(top[i], top[j], d));
const container = html`<svg class="glass" viewBox="0 0 940 1300" aria-hidden="true"><defs><linearGradient id="hg0" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#77bffa" stop-opacity=".5"/><stop offset="1" stop-color="#77bffa" stop-opacity=".14"/></linearGradient><linearGradient id="hg1" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#7bd9e3" stop-opacity=".46"/><stop offset="1" stop-color="#7bd9e3" stop-opacity=".12"/></linearGradient></defs>
  <polygon points="${p(...floor)}" fill="#7bd9e3" fill-opacity=".55"/><polygon points="${p(floor[1], floor[2], top[2], top[1])}" fill="url(#hg0)"/><polygon points="${p(floor[2], floor[3], top[3], top[2])}" fill="url(#hg1)"/><path d="M${p(floor[1], floor[2], floor[3])}M${p(floor[2], top[2])}" fill="none" stroke="#fff" stroke-opacity=".8" stroke-width="4"/></svg>
  <span class="reel is-pile" data-reel="pile">${img('pile', 360, 481)}</span>
  <svg class="glass" viewBox="0 0 940 1300" aria-hidden="true"><defs><linearGradient id="hg2" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#fff" stop-opacity=".02"/><stop offset="1" stop-color="#fff" stop-opacity=".42"/></linearGradient></defs><g fill="url(#hg2)"><polygon points="${shine(0, 1, 0.16, 0.39, 0.7, 0.47)}"/><polygon points="${shine(0, 1, 0.46, 0.52, 0.84, 0.78)}"/><polygon points="${shine(0, 3, 0.6, 0.375, 0.11, 0.34)}"/></g><path class="glass-edge" d="M${p(...top, top[0])}M${p(floor[3], floor[0], floor[1])}M${p(floor[0], top[0])}M${p(floor[1], top[1])}M${p(floor[3], top[3])}"/></svg>`;

/* ---------- 十件实物 ---------- */
const ART = {
  robot: () => html`<span class="reel" data-reel="robot">${img('robot', 460, 558, ' fetchpriority="high"')}</span>`,
  nphard: () => container,
  planning: () => img('planning', 900, 662),
  spatial: () => img('spatial', 475, 473),
  mechanical: () => html`<span class="reel" data-reel="gears">${img('gears', 800, 574)}</span>`,
  electronics: () => html`<span class="sway">${img('board', 560, 593)}</span>`,
  systems: () => html`${[2, 1, 0].map((i) => html`<span class="stack is-${i}">${img(`stack${i}`, 600, 666)}</span>`)}`,
  game: () => html`${img('game', 900, 484)}<svg class="stone" viewBox="0 0 40 40" aria-hidden="true"><ellipse cx="22" cy="24" rx="15" ry="8.5" fill="#3c3f80" opacity=".5" class="stone-shade"/><g class="stone-body"><ellipse cx="20" cy="20" rx="15.5" ry="10.5" fill="#0c1430"/><ellipse cx="15.5" cy="15.8" rx="5" ry="2.2" fill="#b9c8ee" opacity=".75" transform="rotate(-16 15.5 15.8)"/></g></svg>`,
  arena: () => html`${img('arena', 900, 524)}<canvas class="field" width="1120" height="720" data-arena aria-hidden="true"></canvas>`,
  math: () => html`${img('spire', 820, 718)}<span class="sparks" aria-hidden="true">${Array.from({ length: 9 }, (_, i) => html`<i style="--n:${i};--sx:${[-30, 22, -12, 34, -40, 8, 40, -20, 16][i]}"></i>`)}</span>`,
};
// hit 是能点到的范围，按实物的外形圈出来，图上空的地方让给后面的实物
export const PLACE = {
  math: { x: 1150, y: 14, w: 356, z: 10, d: 0.15, at: [50, 34], order: 0, hit: '50 0,56 34,64 48,72 74,100 96,100 100,0 100,0 96,28 74,36 48,44 34' },
  spatial: { x: 26, y: 80, w: 300, z: 20, d: 0.3, at: [62, 40], order: 1, hit: '3 42,14 40,64 34,72 0,78 34,100 38,98 68,100 74,18 100,0 80' },
  systems: { x: 1364, y: 96, w: 226, z: 30, d: 0.4, at: [48, 18], order: 2, hit: '0 12,17 0,100 20,100 88,80 100,0 82' },
  nphard: { x: 176, y: 262, w: 206, z: 60, d: 0.8, at: [50, 24], order: 4, hit: '1 5,60 1,98 8,93 87,34 99,6 79' },
  planning: { x: -16, y: 440, w: 440, z: 70, d: 1, at: [46, 34], order: 6, hit: '38 0,52 6,82 24,100 32,85 74,73 100,43 76,46 64,24 58,0 46,8 32,16 32' },
  electronics: { x: 452, y: 392, w: 166, z: 64, d: 0.9, at: [50, 18], order: 5, hit: '50 0,85 14,100 48,85 86,50 100,15 86,0 48,15 14' },
  robot: { x: 676, y: 300, w: 318, z: 95, d: 1.3, at: [38, 12], order: 9, hit: '30 0,48 4,68 18,60 34,52 50,62 82,52 92,4 92,0 74,28 60,14 40,10 26,26 16' },
  arena: { x: 404, y: 552, w: 404, z: 90, d: 1.5, at: [66, 26], order: 8, hit: '0 42,73 0,100 46,100 54,25 100,0 48' },
  mechanical: { x: 968, y: 386, w: 326, z: 66, d: 1, at: [56, 14], order: 5, hit: '0 40,20 12,80 0,86 24,98 30,100 66,40 100,10 96' },
  game: { x: 1140, y: 486, w: 476, z: 76, d: 1.2, at: [44, 26], order: 7, hit: '5 24,52 0,94 40,94 56,36 96,5 38' },
};

const object = (task) => {
  const o = PLACE[task.slug];
  return html`<a class="obj is-${task.slug}" href="${links.task(task)}" aria-label="${pick(task.area)} ${pick(task.title)}" data-key="${task.key}" data-at="${o.at.join()}" style="--x:${o.x};--y:${o.y};--w:${o.w};--z:${o.z};--d:${o.d};--i:${o.order}">
    <span class="obj-move"><span class="obj-lift">${ART[task.slug]()}</span></span>
    <span class="obj-hit" style="clip-path:polygon(${o.hit.split(',').map((v) => v.split(' ').map((n) => `${n}%`).join(' ')).join(',')})"></span>
    <span class="obj-name" aria-hidden="true">${pick(task.area)}</span>
  </a>`;
};

/* ---------- 场地 ---------- */
const TRACK = 'M-420 500C-120 500 200 596 420 604S690 634 800 652S1180 742 1420 700S1800 560 2020 560';
const lane = (w, cls) => html`<path d="${TRACK}" class="${cls}" style="stroke-width:${w}"/>`;
const track = html`<svg class="track" viewBox="0 0 1600 740" aria-hidden="true"><g class="track-side">${lane(134, '')}</g>${lane(134, 'is-white')}${lane(128, 'is-road')}${lane(66, 'is-white')}${lane(62, 'is-road')}${lane(2.4, 'is-white')}</svg>
<svg class="track-marks" viewBox="480 540 640 210" aria-hidden="true"><path d="${TRACK}"/></svg>`; // 脚下往后退的横线单独一层，逐帧重画的范围小

const ground = html`<svg class="ground" viewBox="0 0 1600 740" aria-hidden="true">
  <g class="ground-grid">${Array.from({ length: 21 }, (_, i) => html`<path d="M${-900 + i * 170} 300L${-1700 + i * 170} 900"/>`)}${Array.from({ length: 9 }, (_, i) => html`<path d="M-600 ${280 + i * 78}L2200 ${640 + i * 78}"/>`)}</g></svg>`;

export function hero(data) {
  const title = t('common.site.name');
  const parts = title === 'AI十项高难' ? ['AI', '十项', '高难'] : splitTitle(title).filter(Boolean);
  return html`<section class="hero" aria-label="${title}">
  <div class="stage" data-stage>
    <div class="stage-floor" aria-hidden="true">${ground}${track}</div>
    <h1 class="hero-title"${attrs({ 'data-n': parts.length })}>${parts.map((s, i) => html`<span class="hero-word" style="--i:${i}">${engrave(s.trim())}</span>${i < parts.length - 1 && ' '}`)}</h1>
    <p class="hero-sub"><i lang="en">AI Decathlon Hard</i><span>${t('common.site.sub')}</span></p>
    ${data.tasks.map(object)}
    <div class="lead-tag" data-lead aria-hidden="true"><b></b><span></span></div>
  </div>
</section>`;
}
