import { boot } from '../../shell/boot.js';
import { reduced } from '../../motion.js';

boot(({ root }) => {
  const scroll = root.querySelector('.scroll');
  const bands = [...scroll.querySelectorAll('.band')];
  const links = [...scroll.querySelectorAll('.index a')];
  const svg = scroll.querySelector('.route');
  const line = svg.querySelector('.route-done');
  const tip = svg.querySelector('.route-tip');
  const list = scroll.querySelector('.index ol');
  const long = line.getTotalLength();
  let now = -1;
  let frame = 0;

  /** 线上高度为 y 的那一点。线一路向下，二分就能找到 */
  const at = (y) => {
    let a = 0, b = long;
    for (let i = 0; i < 18; i++) {
      const m = (a + b) / 2;
      if (line.getPointAtLength(m).y < y) a = m;
      else b = m;
    }
    return line.getPointAtLength(a);
  };

  function draw() {
    frame = 0;
    const eye = innerHeight * 0.52;
    const boxes = bands.map((b) => b.getBoundingClientRect());
    const i = Math.max(0, boxes.findLastIndex((b) => b.top <= eye));
    if (i !== now) {
      now = i;
      links.forEach((a, k) => (k === i ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current')));
      if (list.scrollWidth > list.clientWidth) list.scrollTo({ left: links[i].offsetLeft - list.clientWidth / 2 + links[i].offsetWidth / 2, behavior: 'smooth' });
      scroll.dataset.on = bands[i].id;
    }
    // 实物比地面走得稍慢一点
    if (!reduced()) bands.forEach((b, k) => boxes[k].bottom > -200 && boxes[k].top < innerHeight + 200 && b.style.setProperty('--go', ((boxes[k].top + boxes[k].height / 2 - innerHeight / 2) / innerHeight).toFixed(3)));
    const box = svg.getBoundingClientRect();
    if (!box.height) return;
    const y = Math.min(svg.viewBox.baseVal.height, Math.max(0, ((eye - box.top) / box.height) * svg.viewBox.baseVal.height));
    const p = at(y);
    line.style.clipPath = `inset(-130px -40px ${svg.viewBox.baseVal.height - y}px -40px)`;
    tip.setAttribute('transform', `translate(${p.x.toFixed(1)} ${y.toFixed(1)})`);
  }
  const ask = () => (frame ||= requestAnimationFrame(draw));
  addEventListener('scroll', ask, { passive: true });
  addEventListener('resize', ask);
  draw();
});
