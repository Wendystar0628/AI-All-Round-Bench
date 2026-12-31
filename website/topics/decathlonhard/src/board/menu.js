// 选项按钮：「排序 | 总分 ▾」，点开在下面列出选项。上下键移动，选一项就收起。
//
//   page.js   choice('sort', { label: '排序', options: [{ value, text, note?, group? }], value: 'total' })
//   main.js   const sort = wireChoice(root, 'sort', (value) => …)
//             sort.set('cost')    别处改了值，只更新显示        sort.disable(true, '写在按钮上的话')
import { attrs, html } from '../core/index.js';

let seq = 0;

export function choice(name, { label, options, value, icon = null, plain = false }) {
  const id = `menu-${name}-${(seq = (seq + 1) % 1e4)}`;
  const now = options.find((o) => o.value === value);
  let group = null;
  return html`<span class="choice" data-choice="${name}"><button type="button" class="tb${plain && ' is-plain'}" popovertarget="${id}" aria-haspopup="menu" aria-expanded="false">${icon}<span class="tb-key">${label}</span>${!plain && html`<b class="tb-value">${now?.text}</b>`}<i class="tb-caret" aria-hidden="true"></i></button>
<span class="menu" id="${id}" popover role="menu" aria-label="${label}">${options.map((o) => {
    const head = o.group && o.group !== group && html`<span class="menu-group" role="presentation">${(group = o.group)}</span>`;
    return html`${head}<button type="button" class="menu-item" role="menuitemradio" data-value="${o.value}"${attrs({ 'aria-checked': String(!plain && o.value === value) })}><span>${o.text}</span>${o.note && html`<small>${o.note}</small>`}</button>`;
  })}</span></span>`;
}

export function wireChoice(root, name, onPick) {
  const el = root.querySelector(`[data-choice="${name}"]`);
  if (!el) return { set() {}, disable() {} };
  const button = el.querySelector('.tb');
  const menu = el.querySelector('.menu');
  const items = [...menu.querySelectorAll('.menu-item')];
  const shown = el.querySelector('.tb-value');
  let now = items.find((x) => x.getAttribute('aria-checked') === 'true')?.dataset.value;
  const set = (v) => {
    now = v;
    for (const x of items) x.setAttribute('aria-checked', String(x.dataset.value === v));
    if (shown) shown.textContent = items.find((x) => x.dataset.value === v)?.querySelector('span').textContent ?? '';
  };
  menu.addEventListener('toggle', (e) => {
    const open = e.newState === 'open';
    button.setAttribute('aria-expanded', String(open));
    if (!open) return;
    const r = button.getBoundingClientRect();
    menu.style.minWidth = `${r.width}px`;
    const below = r.bottom + 6 + menu.offsetHeight < innerHeight - 8 || r.top < menu.offsetHeight + 14;
    menu.style.top = `${below ? r.bottom + 6 : r.top - 6 - menu.offsetHeight}px`;
    menu.style.left = `${Math.max(8, Math.min(r.left, document.documentElement.clientWidth - menu.offsetWidth - 8))}px`;
    (items.find((x) => x.dataset.value === now) ?? items[0])?.focus({ preventScroll: true });
  });
  menu.addEventListener('keydown', (e) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    items[(items.indexOf(document.activeElement) + step + items.length) % items.length].focus();
  });
  menu.addEventListener('click', (e) => {
    const v = e.target.closest('.menu-item')?.dataset.value;
    if (v == null) return;
    menu.hidePopover();
    if (shown && v === now) return;
    if (shown) set(v);
    onPick(v);
  });
  addEventListener('scroll', () => menu.matches(':popover-open') && menu.hidePopover(), { passive: true });
  return {
    set,
    disable(on, text) {
      button.disabled = on;
      if (shown) shown.textContent = on && text ? text : items.find((x) => x.dataset.value === now)?.querySelector('span').textContent;
    },
  };
}
