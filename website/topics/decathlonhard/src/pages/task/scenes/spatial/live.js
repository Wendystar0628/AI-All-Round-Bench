import { t, tv } from '../../../../core/index.js';
import { reduced } from '../../../../motion.js';
import { GROUPS, FIRST, groupOf, name, triple } from './groups.js';

const files = import.meta.glob('./atlas/*.webp', { eager: true, query: '?url', import: 'default' });
const src = (i) => files[`./atlas/m0${String(i + 1).padStart(2, '0')}.webp`];
const TURN = 18; // 墙上每一列占 18 度
const load = (() => {
  const seen = new Map();
  return (i) => seen.get(i) ?? seen.set(i, new Promise((ok) => {
    const img = new Image();
    img.onload = () => ok(img);
    img.src = src(i);
  })).get(i);
})();

export default (root) => {
  const $ = (q) => root.querySelector(q), all = (q) => [...root.querySelectorAll(q)];
  const ring = $('[data-ring]'), wall = $('[data-wall]'), big = $('[data-big]'), trace = $('[data-trace]'), cards = all('.sp-card');
  let at = FIRST, angle = 0, goal = 0, speed = 0, held = null, raf = 0, last = 0, moved = false, reel = 0, turnNo = 0;

  /* ---------- 环形墙 ---------- */
  const paint = () => {
    ring.style.setProperty('--turn', angle.toFixed(3));
    for (const c of cards) {
      const a = ((c.style.getPropertyValue('--c') * TURN + angle + 540) % 360) - 180;
      c.classList.toggle('is-out', Math.abs(a) > 60);
    }
  };
  function tick(now) {
    raf = 0;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (!held) {
      if (Math.abs(speed) > 1.5) (angle += speed * dt), (speed *= Math.exp(-3.4 * dt)), (goal = angle);
      else {
        speed = 0;
        const d = goal - angle;
        angle = Math.abs(d) < 0.03 ? goal : angle + d * (1 - Math.exp(-5.5 * dt));
      }
    }
    paint();
    if (held || speed || angle !== goal) raf = requestAnimationFrame(tick);
  }
  const wake = () => raf || ((last = performance.now()), (raf = requestAnimationFrame(tick)));
  /** 转到第 i 张在画面右侧露出来 */
  const face = (i, jump) => {
    const want = 25 - Math.floor(i / 3) * TURN;
    goal = angle + ((((want - angle) % 360) + 540) % 360) - 180;
    if (jump || reduced()) (angle = goal), paint();
    else wake();
  };

  /* ---------- 大图 ---------- */
  async function show(i, { fly = true } = {}) {
    const from = cards[i].getBoundingClientRect(), same = triple(at)?.includes(i), my = ++turnNo;
    at = i;
    const img = await load(i);
    if (my !== turnNo) return;
    big.src = img.src;
    big.alt = name(i);
    if (fly && !same && !reduced() && from.width > 30 && from.right > 0 && from.left < innerWidth) {
      const to = big.getBoundingClientRect(), k = from.width / to.width;
      big.animate([{ transform: `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${k})`, opacity: 0.4 }, { transform: 'none', opacity: 1 }], { duration: 420, easing: 'cubic-bezier(.22,.7,.2,1)' });
    }
    if (!same) face(i);
    const g = groupOf(i), three = triple(i);
    $('[data-name]').textContent = name(i);
    $('[data-count]').textContent = `${i + 1} / 60`;
    all('[data-group]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.group === g)));
    cards.forEach((c, k) => (c.classList.toggle('is-on', k === i), c.classList.toggle('is-dim', groupOf(k) !== g)));
    $('[data-three]').hidden = !three;
    all('[data-frame]').forEach((b, k) => (b.setAttribute('aria-pressed', String(three?.[k] === i)), (b.textContent = tv(`task.spatial.${g === 'trial' ? 'trials' : 'frames'}`)[k])));
    draw();
    three?.forEach(load);
    if (matchMedia('(max-width: 1080px)').matches) cards[i].scrollIntoView({ block: 'nearest', inline: 'center', behavior: reduced() ? 'auto' : 'smooth' });
  }

  // 和同组的另一张逐点比较：没动的褪成灰，动了的留成黄色，原来的位置留一层蓝影
  async function draw() {
    const three = triple(at), btn = $('[data-moved]');
    btn.setAttribute('aria-pressed', String(moved && !!three));
    btn.classList.toggle('is-main', !(moved && three));
    trace.hidden = !(moved && three);
    if (trace.hidden) return;
    const now = at, k = three.indexOf(at), [a, b] = await Promise.all([load(at), load(three[(k + 2) % 3])]);
    if (now !== at) return;
    const W = trace.width, H = trace.height, g = trace.getContext('2d', { willReadFrequently: true });
    const read = (img) => (g.drawImage(img, 0, 0, W, H), g.getImageData(0, 0, W, H));
    const old = read(b).data, pic = read(a), p = pic.data, hit = new Uint8Array(W * H);
    for (let i = 0; i < hit.length; i++) hit[i] = Math.abs(p[i * 4] - old[i * 4]) + Math.abs(p[i * 4 + 1] - old[i * 4 + 1]) + Math.abs(p[i * 4 + 2] - old[i * 4 + 2]) > 70;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x, o = i * 4, near = hit[i] + (hit[i - 1] ?? 0) + (hit[i + 1] ?? 0) + (hit[i - W] ?? 0) + (hit[i + W] ?? 0);
      const l = p[o] * 0.3 + p[o + 1] * 0.59 + p[o + 2] * 0.11;
      if (near < 3) {
        const v = 176 + l * 0.31;
        (p[o] = v - 4), (p[o + 1] = v), (p[o + 2] = v + 6);
      } else if (l > 246) (p[o] = 150), (p[o + 1] = 186), (p[o + 2] = 240);
      else (p[o] = 70 + l * 0.84), (p[o + 1] = 44 + l * 0.76), (p[o + 2] = l * 0.3);
    }
    g.putImageData(pic, 0, 0);
  }

  /* ---------- 操作 ---------- */
  const stop = () => (clearInterval(reel), (reel = 0));
  // 三张一组的来回翻，看它怎么动
  const play = () => {
    stop();
    if (reduced()) return;
    let n = 0;
    reel = setInterval(() => {
      const three = triple(at);
      if (!three || ++n > 9) return stop();
      show(three[(three.indexOf(at) + 1) % 3]);
    }, 760);
  };
  const go = (i) => (stop(), show((i + 60) % 60));
  root.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.i && !far) go(+b.dataset.i);
    if (b.dataset.step) {
      const three = triple(at);
      go(at + (three && b.dataset.step > 0 ? 3 - (at % 3) : three ? -(at % 3) - (triple(at - (at % 3) - 1) ? 3 : 1) : +b.dataset.step));
    }
    if (b.dataset.group) go(GROUPS.find(([g]) => g === b.dataset.group)[1]), triple(at) && play();
    if (b.dataset.frame) stop(), show(triple(at)[b.dataset.frame]);
    if ('moved' in b.dataset) {
      moved = !(moved && triple(at));
      if (triple(at)) draw(), moved && play();
      else go(42), play();
    }
  });
  $('[data-screen]').addEventListener('keydown', (e) => {
    const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (d) e.preventDefault(), go(at + d);
  });
  let far = 0;
  wall.addEventListener('pointerdown', (e) => {
    if (e.button || matchMedia('(max-width: 1080px)').matches) return;
    held = { x: e.clientX, t: e.timeStamp };
    far = speed = 0;
    wake();
  });
  addEventListener('pointermove', (e) => {
    if (!held) return;
    const dx = e.clientX - held.x, a = dx * 0.052;
    if (Math.abs((far += Math.abs(dx))) > 5) wall.classList.add('is-held');
    speed = speed * 0.5 + (a / Math.max(0.004, (e.timeStamp - held.t) / 1000)) * 0.5;
    held = { x: e.clientX, t: e.timeStamp };
    angle += a;
    goal = angle;
  });
  const drop = (e) => {
    if (!held) return;
    if (e.timeStamp - held.t > 90) speed = 0;
    held = null;
    wall.classList.remove('is-held');
    if (far < 6) far = 0;
    else setTimeout(() => (far = 0));
    wake();
  };
  addEventListener('pointerup', drop);
  addEventListener('pointercancel', drop);

  face(at, true);
  cards.forEach((c, k) => (c.classList.toggle('is-on', k === at), c.classList.toggle('is-dim', groupOf(k) !== groupOf(at))));
};
