// 测试说明的交互：目录、限时钟面的指针、时间线走一遍、换限时
import { boot } from '../../shell/boot.js';
import { loop, onEnter } from '../../motion.js';
import { wireToc } from '../../reading/toc.js';
import { ALL, SPAN, START, STOP } from './line.js';

const ramp = (t, a, b) => Math.min(1, Math.max(0, (t - a) / (b - a)));
const ease = (x) => x * x * (3 - 2 * x);

boot(({ root }) => {
  wireToc(root);

  /* 钟面：各圈从 0 长到自己的分钟数，指针慢慢扫，扫过一圈的终点时那里的圆点亮起 */
  const face = root.querySelector('[data-dial]');
  onEnter(face, () => face.classList.add('is-in'));
  const hand = face.querySelector('.ab-hand');
  const rings = [...face.querySelectorAll('.ab-ring')];
  loop(face, (sec) => {
    const m = (sec * 7) % 200;
    hand.style.transform = `rotate(${Math.min(m, 180) * 1.5}deg)`;
    for (const r of rings) r.classList.toggle('is-past', m >= +r.dataset.minutes);
  }, { still: 180 / 7 });

  /* 换限时：尺子不变，刻度上的分钟数变 */
  const box = root.querySelector('[data-run]');
  const setLimit = (n) => {
    for (const b of box.querySelectorAll('[data-limit]')) b.setAttribute('aria-pressed', String(b.dataset.limit === n));
    for (const p of box.querySelectorAll('[data-fields]')) p.hidden = p.dataset.fields !== n;
    for (const x of box.querySelectorAll('[data-at]')) x.textContent = Math.round(n * x.dataset.at);
  };
  setLimit(box.querySelector('[data-limit][aria-pressed="true"]').dataset.limit);

  /* 时间线：答卷从开场提示走到评分，14 秒一遍 */
  const $ = (s) => box.querySelector(s);
  const parts = [...box.querySelectorAll('.ab-art')].map((el, i) => ({
    gone: el.querySelector('.ab-gone'),
    paper: el.querySelector('.ab-paper'),
    from: SPAN.slice(0, i).reduce((a, b) => a + b, 0),
    x0: i ? 0 : START,
    len: SPAN[i],
  }));
  const [bell, stop, again, gate, needle] = ['.ab-bell', '.ab-stop', '.ab-again', '.ab-gate', '.ab-needle'].map($);
  loop(box, (sec) => {
    const s = sec % 14;
    const u = s < 5.8 ? STOP * ramp(s, 0.6, 5.8) : s < 7 ? STOP : STOP + (ALL - STOP) * ramp(s, 7, 9.4);
    const out = ease(ramp(s, 9.9, 10.9)); // 收卷后送去评分
    for (const p of parts) {
      const here = u - p.from;
      p.gone.setAttribute('width', Math.min(p.len, Math.max(0, here)));
      const on = here >= 0 && (here < p.len || p === parts.at(-1));
      p.paper.style.visibility = on && out < 1 ? 'visible' : 'hidden';
      p.paper.setAttribute('transform', `translate(${(p.x0 + here + out * 74).toFixed(1)} ${(-3 + out * 26).toFixed(1)}) scale(${1 - out * 0.35})`);
    }
    const half = 0.6 + (ALL / 2 / STOP) * 5.2;
    bell.style.transform = `rotate(${(Math.sin((s - half) * 22) * 15 * (s > half ? Math.exp(-(s - half) * 1.8) : 0)).toFixed(2)}deg)`;
    const back = ramp(s, 6, 7);
    stop.style.opacity = s > 5.7 && s < 7 ? 1 : 0.4;
    again.parentNode.style.setProperty('--turn', `${(ease(back) * 360).toFixed(1)}deg`);
    gate.style.transform = `translateY(${(-62 * (1 - ease(ramp(s, 9.2, 9.7)))).toFixed(1)}px)`;
    needle.style.transform = `rotate(${(-90 + 116 * ease(ramp(s, 10.9, 12))).toFixed(1)}deg)`;
  }, { still: 13 });

  box.addEventListener('click', (e) => {
    const b = e.target.closest('[data-limit]');
    if (b) setLimit(b.dataset.limit);
  });
});
