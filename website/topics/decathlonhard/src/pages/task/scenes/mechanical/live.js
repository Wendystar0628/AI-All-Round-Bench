import { mountStage } from '../../../../stage/index.js';
import { t } from '../../../../core/index.js';
import { GEARS, SETS, START, height, ratio } from './gears.js';

export default (root) => {
  const $ = (q) => root.querySelector(q), $$ = (q) => [...root.querySelectorAll(q)];
  const stage = mountStage($('.stage'), () => import('./model.js'), {}, { margin: 300 });
  let modes = [...GEARS[START - 1]], sets = [...SETS];

  const show = () => {
    const at = GEARS.findIndex((g) => g.every((m, k) => m === modes[k]));
    $$('[data-gear]').forEach((b, i) => b.setAttribute('aria-pressed', String(i === at)));
    $$('[data-unit]').forEach((b) => b.setAttribute('aria-pressed', String(modes[b.dataset.unit] === Number(b.dataset.m))));
    $('.mx-bars').classList.toggle('is-none', at < 0);
  };
  const go = (next) => {
    modes = [...next];
    show();
    stage.on((m) => m.gear(modes));
  };
  root.addEventListener('click', (e) => {
    const g = e.target.closest('[data-gear]'), u = e.target.closest('[data-unit]'), o = e.target.closest('[data-open]');
    if (g) go(GEARS[g.dataset.gear]);
    if (u) go(modes.map((m, k) => (k === Number(u.dataset.unit) ? Number(u.dataset.m) : m)));
    if (o) {
      const on = o.getAttribute('aria-pressed') !== 'true';
      o.setAttribute('aria-pressed', String(on));
      stage.on((m) => m.open(on));
    }
  });
  // 改一只齿轮：用到它的挡位一起变，柱子上留一道原来的高度
  root.addEventListener('change', (e) => {
    const k = e.target.dataset.teeth;
    if (k == null) return;
    sets[k] = Number(e.target.value);
    let n = 0;
    $$('[data-gear]').forEach((b, i) => {
      const was = height(ratio(SETS, GEARS[i])), now = height(ratio(sets, GEARS[i])), moved = Math.abs(was - now) > 1e-6;
      b.style.setProperty('--h', now.toFixed(3));
      b.style.setProperty('--was', was.toFixed(3));
      b.classList.toggle('is-moved', moved);
      n += moved;
    });
    $('[data-out]').textContent = n ? t('task.mechanical.moved', { n }) : '';
    stage.on((m) => m.teeth(sets));
  });
  show();
};
