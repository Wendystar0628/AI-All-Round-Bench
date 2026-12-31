// 3D 舞台的入口，在 live.js、main.js 里用。这个文件不带 three，滚到附近才去载入引擎和模型。用法见 README.md「3D 舞台」。
//
//   const stage = mountStage(el, () => import('./model.js'), ctx, { always });
//     el      stageBox 写出的 .stage
//     load    模型文件，默认导出 async (s, ctx) => ({ frame(t, dt), …自己的方法 })
//     always  开了「减少动态效果」也载入，用于没有 3D 就不能操作的演示。模型里看 s.calm，为真时不做动画
//   stage.ready    载入并画出第一帧后得到模型返回的对象；不载入时一直等着，静态图就是完整的画面
//   stage.on(fn)   载入后调用 fn(模型返回的对象)，没载入时什么都不做
import { reduced } from '../motion.js';

let gl;
export const hasWebGL = () => {
  if (gl == null) {
    try {
      gl = !!document.createElement('canvas').getContext('webgl2');
    } catch {
      gl = false;
    }
  }
  return gl;
};

export function mountStage(el, load, ctx = {}, { always = false, margin = 500 } = {}) {
  let done;
  const ready = new Promise((r) => (done = r));
  const own = { el, ready, on: (fn) => ready.then(fn) };
  if (!el) return own;
  el.stage = own;
  drawLeads(el);
  const shooting = new URLSearchParams(location.search).has('still'); // scripts/still.mjs 正在导出静态图
  if (!hasWebGL() || (reduced() && !always && !shooting)) return own;
  const start = async () => {
    io.disconnect();
    try {
      const [{ createStage }, model] = await Promise.all([import('./core.js'), load()]);
      const s = createStage(el, { shooting });
      own.s = s;
      done(await s.run(model.default, ctx));
    } catch (e) {
      console.error('[stage]', e); // 静态图留在原处
      el.querySelector('.stage-canvas')?.remove();
      el.classList.remove('is-live');
    }
  };
  const io = new IntersectionObserver((list) => list.some((x) => x.isIntersecting) && start(), { rootMargin: `${margin}px 0px` });
  io.observe(el);
  return own;
}

/** 引线：从标注离锚点近的一侧接出，先横着走一小段再折向锚点 */
export function lead(label, x, y, u, frame, side) {
  const r = label.getBoundingClientRect();
  const l = (r.left - frame.left) / u, t = (r.top - frame.top) / u, w = r.width / u, h = r.height / u;
  const cx = l + w / 2, cy = t + h / 2;
  const at = side ?? (Math.abs(x - cx) * h > Math.abs(y - cy) * w ? (x > cx ? 'right' : 'left') : y > cy ? 'bottom' : 'top');
  const [a, b, dx, dy] = { right: [l + w, cy, 1, 0], left: [l, cy, -1, 0], bottom: [cx, t + h, 0, 1], top: [cx, t, 0, -1] }[at];
  const run = 10 / u;
  return `M${a.toFixed(1)} ${b.toFixed(1)}L${(a + dx * run).toFixed(1)} ${(b + dy * run).toFixed(1)}L${x.toFixed(1)} ${y.toFixed(1)}`;
}

// 载入 3D 之前，按静态图里记下的锚点先把引线画好
function drawLeads(el) {
  const draw = () => {
    if (el.classList.contains('is-live')) return ro.disconnect();
    const box = el.querySelector('.stage-frame'), frame = box.getBoundingClientRect(), u = frame.width / Number(getComputedStyle(el).getPropertyValue('--fw'));
    for (const g of box.querySelectorAll('[data-lead][data-at]')) {
      const label = box.querySelector(`[data-mark="${g.dataset.lead}"]`);
      if (!label) continue;
      const [x, y] = g.dataset.at.split(' ').map(Number);
      g.querySelector('path').setAttribute('d', lead(label, x, y, u, frame, label.dataset.side));
      g.querySelector('circle').setAttribute('r', 4 / u);
    }
  };
  const ro = new ResizeObserver(draw);
  ro.observe(el);
}
