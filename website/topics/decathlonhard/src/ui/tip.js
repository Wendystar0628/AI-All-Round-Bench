// 浮签：全站一个。白底，上沿一道深墨蓝边，小三角指着对象，左边名目、右边数值，默认出在对象上方，不盖住它。
//
//   data-tip="一句话"                         写在任何元素上，指向、聚焦或点按时显示
//   attachTip(root, '.cell', (el) => html``)  按选择器给一批元素接浮签，内容现算
//   tipRows(title, [[名目, 数值], …])          浮签里的标准排法
//   showTip(content, at, { side, pinned })    自己控制。at 是元素或 { left, right, top, bottom }；pinned 时可以点里面的链接，点别处或 Esc 收起
//   hideTip()
import { html, node } from '../core/index.js';

let box = null;
let pinned = false;
let owner = null;

export const tipRows = (title, rows = []) =>
  html`${title && html`<b class="tip-title">${title}</b>`}${rows.length > 0 && html`<dl class="tip-rows">${rows.map(([k, v]) => html`<div><dt>${k}</dt><dd class="num">${v}</dd></div>`)}</dl>`}`;

export const isPinned = () => pinned;

export function showTip(content, at, { side = 'top', gap = 10, pinned: pin = false } = {}) {
  box ??= document.body.appendChild(node('<div class="tip" id="tip" role="tooltip"></div>'));
  pinned = pin;
  box.innerHTML = String(content);
  box.classList.toggle('is-pinned', pin);
  const r = at instanceof Element ? at.getBoundingClientRect() : at;
  const w = box.offsetWidth;
  const h = box.offsetHeight;
  const head = document.querySelector('[data-shell="head"]')?.getBoundingClientRect().bottom ?? 0;
  const above = r.top - h - gap;
  const below = r.bottom + gap;
  const up = side === 'top' ? above >= Math.max(head, 0) + 4 || below + h > innerHeight - 4 : below + h > innerHeight - 4 && above >= head;
  const x = (r.left + r.right) / 2;
  const left = Math.round(Math.max(8, Math.min(innerWidth - w - 8, x - w / 2)));
  box.style.left = `${left}px`;
  box.style.setProperty('--tx', `${Math.round(Math.max(14, Math.min(w - 14, x - left)))}px`);
  box.classList.toggle('is-below', !up);
  box.style.top = `${Math.round(up ? above : below)}px`;
  box.classList.add('is-on');
}

export function hideTip() {
  pinned = false;
  owner = null;
  box?.classList.remove('is-on', 'is-pinned');
}

export function attachTip(root, selector, content, options) {
  const show = (el) => {
    if (!el || (pinned && el !== owner)) return;
    const c = content(el);
    if (c == null || c === '') return;
    owner = el;
    showTip(c, el, options);
  };
  const leave = (el) => {
    if (el && owner === el && !pinned) hideTip();
  };
  const of = (e) => e.target.closest?.(selector);
  root.addEventListener('pointerover', (e) => e.pointerType === 'mouse' && show(of(e)));
  root.addEventListener('pointerout', (e) => {
    const el = of(e);
    if (el && e.pointerType === 'mouse' && !el.contains(e.relatedTarget)) leave(el);
  });
  root.addEventListener('focusin', (e) => of(e)?.matches(':focus-visible') && show(of(e)));
  root.addEventListener('focusout', (e) => leave(of(e)));
  // 触屏没有指向，点按显示，再点别处收起
  root.addEventListener('pointerup', (e) => e.pointerType !== 'mouse' && setTimeout(() => show(of(e))));
}

export function wireTips() {
  attachTip(document, '[data-tip]', (el) => html`${el.dataset.tip}`);
  document.addEventListener('pointerdown', (e) => {
    if (box?.classList.contains('is-on') && !box.contains(e.target)) hideTip();
  }, true);
  addEventListener('scroll', () => !pinned && hideTip(), { passive: true });
  addEventListener('keydown', (e) => e.key === 'Escape' && hideTip());
}
