import { mountStage } from '../../../../stage/index.js';
import { t } from '../../../../core/index.js';

export default (root) => {
  const $ = (q) => root.querySelector(q), slide = $('[data-speed]'), value = $('[data-value]');
  let range = [0, 1];
  const stage = mountStage($('.stage'), () => import('./model.js'), {
    // 起跳前、腾空、落地、错过
    say(phase, now) {
      root.dataset.phase = phase;
      slide.disabled = phase === 'air';
      const n = Math.max(1, Math.round((now?.miss ?? 0) * 100)), key = $('[aria-pressed="true"][data-event]').dataset.event;
      $('[data-state]').textContent = phase === 'ready' || phase === 'air' ? t(`task.robot.${phase}`) : t(`task.robot.${key}.${phase}`, { n });
    },
  }, { always: true });

  const sync = (m) => {
    const { key, speed } = m.now;
    range = m.events[key].speed;
    slide.value = ((speed - range[0]) / (range[1] - range[0])) * 100;
    value.textContent = speed.toFixed(1);
  };
  const press = (list, on) => list.forEach((b) => b.setAttribute('aria-pressed', String(b === on)));
  stage.on(sync);
  slide.addEventListener('input', () => stage.on((m) => {
    const v = range[0] + ((range[1] - range[0]) * slide.value) / 100;
    value.textContent = v.toFixed(1);
    m.speed(v);
  }));
  slide.addEventListener('change', () => stage.on((m) => m.go()));
  root.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.event) {
      press(root.querySelectorAll('[data-event]'), b);
      stage.on((m) => (m.pick(b.dataset.event), sync(m)));
    }
    if (b.dataset.shape) {
      const on = b.getAttribute('aria-pressed') !== 'true';
      press(root.querySelectorAll('[data-shape]'), on ? b : null);
      stage.on((m) => m.shape(on ? b.dataset.shape : null));
    }
    if ('go' in b.dataset) stage.on((m) => m.go());
  });
};
