// 首屏实物各自的动作。先显示静态图，页面空下来再取连续画面；离开视口、开了「减少动态效果」都不动。
//   奔跑、齿轮、零件压紧   影片同一批模型渲染的连续画面，拼成一张大图，逐格移动
//   涂色场地               现场画，盖在静态图的盘面上
import { loop, reduced } from '../../motion.js';
import { board } from '../task/scenes/arena/paint.js';
import robot from '../../assets/home/robot-run.webp';
import gears from '../../assets/home/gears-run.webp';
import pile from '../../assets/home/pile-run.webp';

const REEL = {
  robot: { src: robot, cols: 5, n: 20, fps: 17 },
  gears: { src: gears, cols: 4, n: 24, fps: 13 },
  // 零件先松后紧：在十格里来回走，两头停一会儿
  pile: { src: pile, cols: 5, n: 10, step: (t) => { const k = t % 9; return k < 2 ? 9 : k < 4 ? 9 - (k - 2) * 4.5 : k < 7 ? 0 : (k - 7) * 4.5; } },
};

function reel(el, { src, cols, n, fps, step }) {
  const img = new Image();
  img.decoding = 'async';
  img.alt = '';
  img.src = src;
  img.className = 'reel-film';
  img.style.width = `${cols * 100}%`;
  const rows = Math.ceil(n / cols);
  img.decode().then(() => {
    let last = -1;
    const put = (i) => {
      if (i === last) return;
      last = i;
      img.style.transform = `translate(${-(i % cols) * (100 / cols)}%, ${-Math.floor(i / cols) * (100 / rows)}%)`;
    };
    put(step ? n - 1 : 0);
    el.append(img);
    el.classList.add('is-run');
    loop(el, (t) => put(step ? Math.max(0, Math.min(n - 1, Math.round(step(t)))) : Math.floor(t * fps) % n));
  }, () => {});
}

/* ---------- 涂色场地：一个自设的局面，双方各守一半，每回合重复同样的动作 ---------- */
const W = 14, HT = 9;
const noise = (x, y) => { let h = (Math.imul(x + 101, 374761393) + Math.imul(y + 57, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const UNITS = [[1, 5, 0, 1], [3, 2, 0, 2], [3, 6, 0, 5], [2, 7, 0, 4], [4, 4, 0, 4], [2, 3, 0, 4], [5, 6, 0, 6], [5, 3, 0, 4], [1, 1, 0, 6], [7, 7, 1, 4], [7, 5, 1, 4], [7, 3, 1, 5], [9, 4, 1, 3], [10, 7, 1, 1], [9, 6, 1, 6], [11, 5, 1, 4], [12, 7, 1, 5], [8, 1, 1, 4]];
const ACTS = [[2, 7, [5, 7]], [3, 2, [3, 8]], [4, 6, 10], [6, 8, [6, 6]], [7, 6, 11], [9, 6, 6], [10, 6, 4], [11, 7, [5, 2]], [5, 2, [1, 2]], [14, 8, [8, 6]], [12, 6, 7], [16, 7, [13, 5]]];
const WALLS = [[0, 3, 0, 3], [6, 0, 6, 1], [10, 2, 11, 2], [4, 8, 5, 8]];
function game() {
  const D = { w: W, h: HT, walls: Array(W * HT).fill(0), ruins: [], start: Array(W * HT).fill(0) };
  for (const [x0, y0, x1, y1] of WALLS) for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) D.walls[y * W + x] = 1;
  for (let y = 0; y < HT; y++) for (let x = 0; x < W; x++) {
    const s = x - 5.6 - 1.1 * Math.sin(y * 1.1 + 4.2) + 1.6 * (noise(x, y) - 0.5);
    D.start[y * W + x] = D.walls[y * W + x] || (x < 1 && y > 6) || Math.abs(s) < 0.55 ? 0 : (s < 0 ? 1 : 3) + (noise(y, x) < 0.42 ? 1 : 0);
  }
  const u = UNITS.map((q, i) => [i, ...q]);
  const turn = { p: [], u, a: ACTS.map(([i, kind, to]) => [kind, ...UNITS[i], Array.isArray(to) ? to[1] * W + to[0] : to]) };
  D.F = [turn, turn, turn, turn];
  return board(D);
}
function arena(canvas) {
  const g = canvas.getContext('2d');
  const s = canvas.width / W;
  const play = game();
  const view = { cx: canvas.width / 2, cy: canvas.height / 2, x0: 0, y0: 0, x1: canvas.width, y1: canvas.height };
  loop(canvas, (t) => {
    play.draw(g, { x: W / 2 - 0.5, y: HT / 2 - 0.5, s }, 1 + ((t / 2.6 + 0.6) % 1), { view, big: 1.2, fx: 1.6, frame: 0 });
    canvas.classList.add('is-on');
  }, { still: 0 });
}

export function reels(stage) {
  if (reduced()) return;
  const small = matchMedia('(max-width: 720px)').matches;
  const start = () => {
    for (const el of stage.querySelectorAll('[data-reel]')) if (!small || el.dataset.reel === 'robot') reel(el, REEL[el.dataset.reel]);
    arena(stage.querySelector('[data-arena]'));
  };
  const later = () => ('requestIdleCallback' in window ? requestIdleCallback(start, { timeout: 1500 }) : setTimeout(start, 400));
  if (document.readyState === 'complete') later();
  else addEventListener('load', later, { once: true });
}
