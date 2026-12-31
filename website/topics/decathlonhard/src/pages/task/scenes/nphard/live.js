import { mountStage } from '../../../../stage/index.js';
import { parallax } from '../../../../motion.js';
import { t } from '../../../../core/index.js';

export default (root) => {
  const $ = (q) => root.querySelector(q);
  const range = $('[data-level]'), num = $('[data-height]'), say = $('[data-say]');
  parallax($('.np-back'));
  let touched = false;
  const stage = mountStage($('.stage'), () => import('./model.js'), {
    onLevel(h, over) {
      num.textContent = h;
      range.value = h;
      root.classList.toggle('is-over', over > 0);
      if (touched) say.textContent = over ? t('task.nphard.over', { n: over }) : h <= 162 ? t('task.nphard.tight') : t('task.nphard.loose');
    },
  });
  root.querySelector('.stage').addEventListener('pointerdown', () => (touched = true));
  range.addEventListener('input', () => {
    touched = true;
    stage.on((m) => m.set(Number(range.value)));
  });
};
