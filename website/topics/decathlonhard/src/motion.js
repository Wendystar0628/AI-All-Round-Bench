// 动效的时长和做法，见 docs/visual.md「动效」。系统开启「减少动态效果」时全部直接到终态。
//
//   dur('move')                                   毫秒：tap 140，page 300，move 400，grow 900
//   flip(rows, () => list.append(...sorted))      同一批元素换次序，从旧位置滑到新位置
//   tween(from, to, fn)                           数字从旧值走到新值，fn(v) 每帧调用
//   onEnter(el, fn)                               第一次进入视口时调用一次
//   loop(el, (秒, 间隔) => …)                      el 在视口里时逐帧调用，离开就停，回来接着走。返回 { stop, play, pause }
//   parallax(el)                                  指针位置写到 el 的 --px --py（-1 到 1，已缓动），CSS 里乘上幅度用
// 图表首次进入视口从 0 长起：给图的最外层写 data-grow，条的长度用 --v，其余由 charts.css 和 boot() 处理。

const MS = { tap: 140, page: 300, move: 400, grow: 900 };
const EASE = 'cubic-bezier(.22,.7,.2,1)';
const calm = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');

export const reduced = () => !!calm?.matches;
export const dur = (name) => (calm?.matches ? 0 : MS[name]);
const out = (x) => 1 - (1 - x) ** 3;

export function flip(elements, mutate) {
  const list = [...elements];
  const before = new Map(list.map((el) => [el, el.getBoundingClientRect()]));
  mutate();
  if (reduced()) return;
  for (const el of list) {
    if (!el.isConnected) continue;
    const a = before.get(el);
    const b = el.getBoundingClientRect();
    if (!a.height || (a.top === b.top && a.left === b.left)) continue;
    el.animate([{ transform: `translate(${a.left - b.left}px, ${a.top - b.top}px)` }, { transform: 'none' }], { duration: MS.move, easing: EASE });
  }
}

const running = new WeakMap();
/** key 相同的上一次补间会被这一次接过去 */
export function tween(from, to, fn, { ms = dur('move'), key } = {}) {
  if (key) cancelAnimationFrame(running.get(key));
  if (!ms || from === to) return fn(to);
  const start = performance.now();
  const step = (now) => {
    const k = Math.min(1, (now - start) / ms);
    fn(k < 1 ? from + (to - from) * out(k) : to);
    if (k < 1 && key) running.set(key, requestAnimationFrame(step));
    else if (k < 1) requestAnimationFrame(step);
  };
  const id = requestAnimationFrame(step);
  if (key) running.set(key, id);
}

export function onEnter(el, fn) {
  const io = new IntersectionObserver(
    (list) => {
      if (!list.some((e) => e.isIntersecting)) return;
      io.disconnect();
      fn();
    },
    { rootMargin: '0px 0px -12% 0px' }, // 上沿越过窗口底边 12% 就算进入。按露出的比例算，几十行的长表永远到不了
  );
  io.observe(el);
}

/** 秒数从 0 起，只累计露面的时间。减少动态效果时只调用一次 fn(still, 0) */
export function loop(el, fn, { still = 0, margin = '120px' } = {}) {
  if (reduced()) return fn(still, 0), { stop() {}, play() {}, pause() {} };
  let seen = false;
  let held = false;
  let frame = 0;
  let last = 0;
  let clock = 0;
  const step = (now) => {
    const gap = last ? Math.min(0.1, (now - last) / 1000) : 0;
    last = now;
    clock += gap;
    fn(clock, gap);
    frame = requestAnimationFrame(step);
  };
  const run = () => {
    cancelAnimationFrame(frame);
    last = 0;
    if (seen && !held) frame = requestAnimationFrame(step);
  };
  const io = new IntersectionObserver(([e]) => ((seen = e.isIntersecting), run()), { rootMargin: margin });
  io.observe(el);
  return { stop: () => (io.disconnect(), cancelAnimationFrame(frame)), play: () => ((held = false), run()), pause: () => ((held = true), run()) };
}

/** 只在 el 露面、指针移动时才算 */
export function parallax(el, { ease = 0.07 } = {}) {
  if (reduced() || !matchMedia('(hover: hover)').matches) return;
  let seen = false;
  let frame = 0;
  const to = [0, 0];
  const at = [0, 0];
  const step = () => {
    at.forEach((v, i) => (at[i] = v + (to[i] - v) * ease));
    el.style.setProperty('--px', at[0].toFixed(4));
    el.style.setProperty('--py', at[1].toFixed(4));
    frame = seen && Math.hypot(to[0] - at[0], to[1] - at[1]) > 0.002 ? requestAnimationFrame(step) : 0;
  };
  new IntersectionObserver(([e]) => (seen = e.isIntersecting)).observe(el);
  addEventListener('pointermove', (e) => {
    if (!seen || e.pointerType !== 'mouse') return;
    to[0] = (e.clientX / innerWidth) * 2 - 1;
    to[1] = (e.clientY / innerHeight) * 2 - 1;
    frame ||= requestAnimationFrame(step);
  }, { passive: true });
}

/** 从 0 长起的图：<html class="grows"> 时 [data-grow] 里的 --v 压成 0，加上 is-in 后放开 */
export const wireGrow = (root) => {
  for (const el of root.querySelectorAll('[data-grow]:not(.is-in)')) {
    onEnter(el, () => {
      el.classList.add('is-in');
      setTimeout(() => el.classList.add('is-grown'), dur('grow')); // 长完以后，换型号按 --move 的时长走
    });
  }
};

// 换页时名字移到新页题名处：被点的名字带 data-relay，新页的题名带 data-relay-target。
// 接收的一半在页面 <head> 的小脚本里（shell/frame.js），新页第一帧就要用。
export function wireRelay() {
  let from = null;
  const clear = () => {
    if (from) from.style.viewTransitionName = '';
    from = null;
  };
  document.addEventListener('click', (e) => {
    const a = e.target.closest?.('a[href]');
    clear();
    if (!a || a.target || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || reduced()) return;
    const name = a.matches('[data-relay]') ? (a.querySelector('.model-name') ?? a) : a.querySelector('[data-relay]');
    const to = new URL(a.href);
    if (!name || to.origin !== location.origin || to.pathname === location.pathname) return;
    from = name;
    from.style.viewTransitionName = 'relay';
    try {
      sessionStorage.setItem('octa.hard.relay', to.pathname);
    } catch {}
  }, true);
  addEventListener('pageshow', (e) => e.persisted && clear());
}
