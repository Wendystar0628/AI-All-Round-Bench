// 调整权重：十题各一个滑块，0–30，默认都是 10。上面一条按实际占比分成十格。点领域名把这一题去掉或放回来。
import { html, pick, t } from '../core/index.js';
import { EVEN, FULL, getWeights, onWeights, setWeights, shareOf, weightOf } from './state.js';

export const weightsPanel = (data) => html`<div class="wp"><div class="wp-head"><b class="drop-title">${t('common.board.weightsTitle')}</b><span class="wp-strip" aria-hidden="true">${data.tasks.map((x, i) => html`<i data-part="${x.key}"><b class="num">${i + 1}</b></i>`)}</span><span class="drop-acts"><button type="button" class="btn is-small" data-restore>${t('common.board.restore')}</button><button type="button" class="btn is-small" data-close>${t('common.board.done')}</button></span></div>
<div class="wp-list">${data.tasks.map((x, i) => html`<div class="wp-one" data-one="${x.key}"><button type="button" class="wp-name" data-flip="${x.key}"><i class="num">${i + 1}</i><span>${pick(x.area)}</span></button><input type="range" min="0" max="${FULL}" step="1" value="${EVEN}" aria-label="${pick(x.area)}"><span class="wp-share num"></span></div>`)}</div></div>`;

export function wireWeights(el, data) {
  const ones = [...el.querySelectorAll('[data-one]')];
  const paint = () => {
    for (const one of ones) {
      const key = one.dataset.one;
      const w = weightOf(key);
      const input = one.querySelector('input');
      input.value = w;
      input.style.setProperty('--at', w / FULL);
      one.classList.toggle('is-out', w === 0);
      one.querySelector('.wp-share').textContent = shareOf(key);
      el.querySelector(`[data-part="${key}"]`).style.flexGrow = w;
    }
    el.querySelector('[data-restore]').disabled = !getWeights();
  };
  const change = (key, w) => {
    const next = Object.fromEntries(data.tasks.map((x) => [x.key, x.key === key ? w : weightOf(x.key)]));
    if (Object.values(next).some(Boolean)) setWeights(next);
    else paint();
  };
  el.addEventListener('input', (e) => e.target.type === 'range' && change(e.target.closest('[data-one]').dataset.one, Number(e.target.value)));
  el.addEventListener('click', (e) => {
    const key = e.target.closest('[data-flip]')?.dataset.flip;
    if (key) change(key, weightOf(key) ? 0 : EVEN);
    else if (e.target.closest('[data-restore]')) setWeights(null);
  });
  onWeights(paint);
  paint();
}
