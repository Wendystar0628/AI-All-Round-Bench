import { boot } from '../../shell/boot.js';
import { fmtScore, fmtTotal, html, links, pick } from '../../core/index.js';
import { parallax, tween } from '../../motion.js';
import { stateTag } from '../../ui/index.js';
import { reels } from './reels.js';
import { who } from './strips.js';

boot(({ data, root }) => {
  const stage = root.querySelector('[data-stage]');
  parallax(stage);
  new IntersectionObserver(([e]) => stage.classList.toggle('is-off', !e.isIntersecting)).observe(stage);
  leads(stage, data);
  reels(stage);
  if (data.order.length) board(root, data);
});

// 指向或聚焦一件实物：从它身上引一条线出来，写领域名和题目名
function leads(stage, data) {
  const tag = stage.querySelector('[data-lead]');
  const [area, title] = tag.children;
  const show = (el) => {
    const task = data.task(el.dataset.key);
    const [ax, ay] = el.dataset.at.split(',').map(Number);
    const s = stage.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    area.textContent = pick(task.area);
    title.textContent = pick(task.title);
    const w = tag.offsetWidth;
    const h = tag.offsetHeight;
    const x = r.left - s.left + (r.width * ax) / 100;
    const y = r.top - s.top + (r.height * ay) / 100;
    const up = Math.min(78, Math.max(26, y - h - 6));
    const left = Math.max(12, Math.min(s.width - w - 12, x - w * 0.32));
    tag.style.setProperty('--line', `${up}px`);
    tag.style.setProperty('--at', `${(x - left).toFixed(1)}px`);
    tag.style.transform = `translate(${left.toFixed(1)}px, ${(y - h - up).toFixed(1)}px)`;
    tag.classList.add('is-on');
  };
  const hide = () => tag.classList.remove('is-on');
  for (const el of stage.querySelectorAll('.obj')) {
    el.addEventListener('pointerenter', (e) => e.pointerType === 'mouse' && show(el));
    el.addEventListener('pointerdown', (e) => e.pointerType !== 'mouse' && show(el)); // 触屏没有指向，按下时先露出名字
    el.addEventListener('pointerleave', hide);
    el.addEventListener('focus', () => el.matches(':focus-visible') && show(el));
    el.addEventListener('blur', hide);
  }
}

// 换型号：点前几名的一格，或用选择器
function board(root, data) {
  const box = root.querySelector('[data-strips]');
  const picks = [...root.querySelectorAll('[data-pick]')];
  const select = box.querySelector('.who-pick select');
  const total = box.querySelector('.who-total .num');
  let now = box.dataset.id;

  const set = (id) => {
    if (id === now || !data.model(id)) return;
    const old = now;
    now = box.dataset.id = id;
    box.classList.add('is-in');
    if (select) select.value = id;
    for (const b of picks) b.setAttribute('aria-pressed', String(b.dataset.pick === id));
    box.querySelector('.who').innerHTML = String(who(data, id));
    box.querySelector('.who-more').href = links.model(id);
    total.parentElement.style.setProperty('--v', data.score(id).total);
    tween(data.score(old).total, data.score(id).total, (v) => (total.textContent = fmtTotal(v)), { key: total });
    for (const row of box.querySelectorAll('.strip')) {
      const r = data.result(id, row.dataset.key);
      const num = row.querySelector('.end .num');
      const state = row.querySelector('.strip-state');
      row.style.setProperty('--v', r.score ?? 0);
      state.hidden = !r.state;
      state.innerHTML = String(html`${stateTag(r)}`);
      tween(data.result(old, row.dataset.key).score ?? 0, r.score ?? 0, (v) => (num.textContent = fmtScore(v)), { key: num });
    }
  };
  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-pick]');
    if (b) set(b.dataset.pick);
  });
  select?.addEventListener('change', () => set(select.value));
}
