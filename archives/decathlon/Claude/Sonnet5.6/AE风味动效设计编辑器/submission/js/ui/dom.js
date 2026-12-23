// DOM 辅助：元素构造、数值拖拽框、菜单、对话框、提示、图标
export function h(tag, attrs, ...children) {
  const el = document.createElement(tag);
  if (attrs) for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style') Object.assign(el.style, typeof v === 'string' ? {} : v), typeof v === 'string' && (el.style.cssText = v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'html') el.innerHTML = v;
    else if (k in el && k !== 'list' && k !== 'title') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat(4)) if (c !== null && c !== undefined && c !== false) el.append(c.nodeType ? c : document.createTextNode(String(c)));
  return el;
}
export const clear = (el) => { while (el.firstChild) el.removeChild(el.firstChild); return el; };

const ICONS = {
  select: 'M5 2l13 11-6 .6 3.4 6.6-2.7 1.4L9.3 15 5 19z',
  hand: 'M8 11V4.5a1.5 1.5 0 013 0V10h1V3.5a1.5 1.5 0 013 0V10h1V5.5a1.5 1.5 0 013 0V15c0 4-2.5 7-6.5 7-3 0-4.6-1.4-6.2-4.2L3.5 13.6c-.9-1.6 1.1-3 2.3-1.6L8 14z',
  zoom: 'M10.5 3a7.5 7.5 0 015.9 12.1l4.8 4.8-1.8 1.8-4.8-4.8A7.5 7.5 0 1110.5 3zm0 2.4a5.1 5.1 0 100 10.2 5.1 5.1 0 000-10.2z',
  rotate: 'M12 4a8 8 0 11-7.4 5h2.6A5.6 5.6 0 1012 6.4V10L6.5 5.2 12 .5z',
  anchor: 'M11 2h2v5.1a5 5 0 013.9 3.9H22v2h-5.1a5 5 0 01-3.9 3.9V22h-2v-5.1A5 5 0 017.1 13H2v-2h5.1A5 5 0 0111 7.1zm1 7a3 3 0 100 6 3 3 0 000-6z',
  pen: 'M14.5 2l7.5 7.5-3 1-3.5 9.5L5 22l-1-1 7-7a1.8 1.8 0 10-1-1l-7 7-1-1L4 8.5 13.5 5z',
  rect: 'M3 5h18v14H3zm2 2v10h14V7z',
  ellipse: 'M12 4c5.5 0 10 3.6 10 8s-4.5 8-10 8S2 16.4 2 12s4.5-8 10-8zm0 2c-4.5 0-8 2.8-8 6s3.5 6 8 6 8-2.8 8-6-3.5-6-8-6z',
  star: 'M12 2l2.9 6.3 6.9.8-5.1 4.7 1.4 6.8L12 17.2 5.9 20.6l1.4-6.8L2.2 9.1l6.9-.8z',
  text: 'M4 4h16v4h-2V6.5h-4.8V18H16v2H8v-2h2.8V6.5H6V8H4z',
  camera: 'M4 6h10a2 2 0 012 2v1.5L22 6v12l-6-3.5V16a2 2 0 01-2 2H4a2 2 0 01-2-2V8a2 2 0 012-2z',
  pin: 'M12 2a7 7 0 017 7c0 5-7 13-7 13S5 14 5 9a7 7 0 017-7zm0 4.5a2.5 2.5 0 100 5 2.5 2.5 0 000-5z',
  eye: 'M12 5c5 0 9 4.5 10.5 7C21 14.500 17 19 12 19S3 14.500 1.500 12C3 9.500 7 5 12 5zm0 3.500a3.500 3.500 0 100 7 3.500 3.500 0 000-7z',
  lock: 'M7 10V7a5 5 0 0110 0v3h2v11H5V10zm2 0h6V7a3 3 0 00-6 0z',
  unlock: 'M9 10h10v11H5V10h2V7a5 5 0 019.6-2l-1.9.8A3 3 0 009 7z',
  play: 'M6 3l15 9-15 9z', pause: 'M6 4h4v16H6zm8 0h4v16h-4z',
  stepB: 'M5 4h2v16H5zm4 8l10-8v16z', stepF: 'M17 4h2v16h-2zM5 4l10 8-10 8z',
  first: 'M4 4h2v16H4zm3 8l7-7v14zm7 0l7-7v14z', last: 'M18 4h2v16h-2zM3 5l7 7-7 7zm7 0l7 7-7 7z',
  loop: 'M7 7h10v3l5-4.5L17 1v3H5a3 3 0 00-3 3v5h3V8a1 1 0 011-1zm10 10H7v-3l-5 4.5L7 23v-3h12a3 3 0 003-3v-5h-3v4a1 1 0 01-2 1z',
  undo: 'M9 4L2 10.5 9 17v-4.2c5 0 8.5 1.6 11 5.2-1-5.500-4-10.500-11-11z', redo: 'M15 4l7 6.500-7 6.500v-4.200c-5 0-8.500 1.600-11 5.200 1-5.500 4-10.500 11-11z',
  stopwatch: 'M9 1h6v2H9zm3 4a9 9 0 110 18 9 9 0 010-18zm0 2a7 7 0 100 14 7 7 0 000-14zm-1 2h2v5l3 2-1 1.7-4-2.7z',
  diamond: 'M12 3l9 9-9 9-9-9z',
  left: 'M15 4l-8 8 8 8z', right: 'M9 4l8 8-8 8z', down: 'M5 8h14l-7 8z', chevron: 'M8 5l8 7-8 7z',
  plus: 'M11 4h2v7h7v2h-7v7h-2v-7H4v-2h7z', close: 'M6 4.600L12 10.600l6-6L19.400 6l-6 6 6 6L18 19.400l-6-6-6 6L4.600 18l6-6-6-6z',
  blur: 'M12 3a9 9 0 019 9 9 9 0 01-9 9zm-3 2v2H7V5zm0 4v2H6V9zm0 4v2H6v-2zm0 4v2H7v-2z',
  speaker: 'M3 9h4l6-5v16l-6-5H3zm13-1c2 2 2 6 0 8l-1.400-1.400c1.200-1.200 1.200-4 0-5.200zm2.500-2.500c3.500 3.500 3.500 9.500 0 13L17.100 17c2.700-2.700 2.700-7.300 0-10z',
  mute: 'M3 9h4l6-5v16l-6-5H3zm12 0l2-2 2 2 2-2 1.4 1.4-2 2 2 2L21 15l-2-2-2 2-1.4-1.4 2-2-2-2z',
  search: 'M10 4a6 6 0 014.7 9.7l5 5-1.4 1.4-5-5A6 6 0 1110 4zm0 2a4 4 0 100 8 4 4 0 000-8z',
  grid: 'M3 3h18v18H3zm2 2v4h4V5zm6 0v4h4V5zm6 0v4h2V5zM5 11v4h4v-4zm6 0v4h4v-4zm6 0v4h2v-4zM5 17v2h4v-2zm6 0v2h4v-2zm6 0v2h2v-2z',
  layers: 'M12 2l10 5-10 5L2 7zm7.500 9.200L22 12.500l-10 5-10-5 2.500-1.300L12 15zm0 5L22 17.500l-10 5-10-5 2.500-1.300L12 20z',
  dots: 'M5 10a2 2 0 110 4 2 2 0 010-4zm7 0a2 2 0 110 4 2 2 0 010-4zm7 0a2 2 0 110 4 2 2 0 010-4z',
  up: 'M5 16l7-8 7 8z', trash: 'M9 2h6l1 2h5v2H3V4h5zm-4 6h14l-1 14H6z',
  fx: 'M4 4h9v2.500H7V10h5v2.500H7V20H4zm9 7h3l1.700 2.700L19.500 11H22l-3 4.500L22 20h-3l-1.600-2.600L15.700 20h-2.600l3-4.500z',
  cube: 'M12 2l9 5v10l-9 5-9-5V7zm0 2.300L6 7.600l6 3.300 6-3.300zM5 9.300v6.500l6 3.400v-6.500zm14 0l-6 3.400v6.500l6-3.400z',
};
export function icon(name, size = 14) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('width', size); s.setAttribute('height', size);
  s.setAttribute('class', 'icon');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', ICONS[name] || ICONS.dots);
  p.setAttribute('fill', 'currentColor');
  p.setAttribute('fill-rule', 'evenodd');
  s.append(p);
  return s;
}

// ---------- 菜单 ----------
let openMenu = null;
export function closeMenu() { if (openMenu) { openMenu.forEach((m) => m.remove()); openMenu = null; } }
export function menu(x, y, items, parentList) {
  if (!parentList) closeMenu();
  const list = parentList || (openMenu = []);
  const el = h('div', { class: 'menu', role: 'menu' });
  for (const it of items) {
    if (!it) continue;
    if (it === '-') { el.append(h('div', { class: 'menu-sep' })); continue; }
    if (it.header) { el.append(h('div', { class: 'menu-head' }, it.header)); continue; }
    const row = h('button', { class: `menu-item${it.disabled ? ' disabled' : ''}${it.checked ? ' checked' : ''}`, role: 'menuitem', type: 'button' },
      h('span', { class: 'menu-check' }, it.checked ? '✓' : ''), h('span', { class: 'menu-label' }, it.label),
      h('span', { class: 'menu-key' }, it.sub ? '▸' : it.key || ''));
    let sub = null;
    row.addEventListener('pointerenter', () => {
      // 关闭更深层的子菜单
      const i = list.indexOf(el);
      list.splice(i + 1).forEach((m) => m.remove());
      if (it.sub && !it.disabled) {
        const r = row.getBoundingClientRect();
        sub = menu(r.right - 2, r.top - 4, typeof it.sub === 'function' ? it.sub() : it.sub, list);
      }
    });
    row.addEventListener('click', (e) => {
      e.stopPropagation();
      if (it.disabled || it.sub) return;
      closeMenu();
      it.action && it.action();
    });
    void sub;
    el.append(row);
  }
  document.body.append(el);
  list.push(el);
  const r = el.getBoundingClientRect();
  el.style.left = `${Math.max(2, Math.min(x, innerWidth - r.width - 4))}px`;
  el.style.top = `${Math.max(2, Math.min(y, innerHeight - r.height - 4))}px`;
  return el;
}
addEventListener('pointerdown', (e) => { if (openMenu && !openMenu.some((m) => m.contains(e.target))) closeMenu(); }, true);

// ---------- 对话框 ----------
export function modal(title, body, buttons) {
  const overlay = h('div', { class: 'modal-overlay' });
  const close = () => { overlay.remove(); removeEventListener('keydown', onKey, true); };
  const onKey = (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); close(); }
    if (e.key === 'Enter' && e.target.tagName !== 'TEXTAREA') { const p = buttons.find((b) => b.primary); if (p) { e.preventDefault(); e.stopPropagation(); p.action && p.action(); close(); } }
  };
  const box = h('div', { class: 'modal', role: 'dialog', 'aria-label': title },
    h('div', { class: 'modal-title' }, title), h('div', { class: 'modal-body' }, body),
    h('div', { class: 'modal-actions' }, buttons.map((b) => h('button', { class: `btn${b.primary ? ' primary' : ''}`, type: 'button', onclick: () => { if (b.action && b.action() === false) return; close(); } }, b.label))));
  overlay.append(box);
  overlay.addEventListener('pointerdown', (e) => { if (e.target === overlay) close(); });
  addEventListener('keydown', onKey, true);
  document.body.append(overlay);
  const f = box.querySelector('input,select,textarea,button');
  if (f) f.focus();
  return close;
}

let toastBox = null;
export function toast(msg, kind = 'info') {
  if (typeof document === 'undefined') return;
  if (!toastBox) { toastBox = h('div', { class: 'toasts' }); document.body.append(toastBox); }
  if (window.__exporting) return;
  const el = h('div', { class: `toast ${kind}` }, msg);
  toastBox.append(el);
  while (toastBox.children.length > 3) toastBox.firstChild.remove();
  setTimeout(() => el.remove(), 3600);
}

export const fmt = (v, digits = 1) => {
  if (!isFinite(v)) return '0';
  const s = Number(v).toFixed(digits);
  return s.replace(/\.0+$/, '').replace(/(\.\d*?)0+$/, '$1').replace(/^-0$/, '0');
};

/**
 * 可拖拽的数值框：左右拖动改值，单击进入输入
 * onBegin/onInput/onEnd 保证一次拖动为一步撤销
 */
export function numberField({ value, step = 1, min = -1e9, max = 1e9, unit = '', onBegin, onInput, onEnd, title }) {
  const el = h('span', { class: 'num', tabindex: '0', title: title || '拖动改变，单击输入' });
  const digits = step < 0.01 ? 3 : step < 1 ? 2 : 1;
  let cur = value;
  const show = () => { el.textContent = fmt(cur, digits) + unit; };
  show();
  el.set = (v) => { if (!el.querySelector('input')) { cur = v; show(); } };
  const clampV = (v) => Math.max(min, Math.min(max, v));
  const edit = () => {
    const input = h('input', { class: 'num-input', value: fmt(cur, 3), spellcheck: false });
    el.textContent = '';
    el.append(input);
    input.focus(); input.select();
    let finished = false;
    const finish = (ok) => {
      if (finished) return;
      finished = true;
      const text = input.value.trim();
      input.remove();
      if (ok && text !== '') {
        let v = Number(text);
        if (!isFinite(v)) { try { if (/^[\d+\-*/().\s]+$/.test(text)) v = Function(`"use strict";return (${text})`)(); } catch { v = NaN; } }
        if (isFinite(v) && Math.abs(v - cur) > 1e-9) { onBegin && onBegin(); cur = clampV(v); onInput(cur); onEnd && onEnd(); }
      }
      show();
    };
    input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') finish(true);
      else if (e.key === 'Escape') finish(false);
    });
    input.addEventListener('blur', () => finish(true));
    input.addEventListener('pointerdown', (e) => e.stopPropagation());
  };
  el.addEventListener('keydown', (e) => {
    if (e.target !== el) return;
    if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); edit(); }
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault(); e.stopPropagation();
      onBegin && onBegin();
      cur = clampV(cur + (e.key === 'ArrowUp' ? 1 : -1) * step * (e.shiftKey ? 10 : 1));
      show(); onInput(cur); onEnd && onEnd();
    }
  });
  el.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || e.target !== el) return;
    e.preventDefault();
    const x0 = e.clientX, v0 = cur;
    let moved = false;
    el.setPointerCapture(e.pointerId);
    const move = (ev) => {
      const dx = ev.clientX - x0;
      if (!moved && Math.abs(dx) < 3) return;
      if (!moved) { moved = true; onBegin && onBegin(); }
      cur = clampV(v0 + dx * step * (ev.shiftKey ? 10 : ev.altKey ? 0.1 : 1));
      cur = Math.round(cur / (step / 10)) * (step / 10);
      show(); onInput(cur);
    };
    const up = () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      if (moved) onEnd && onEnd(); else edit();
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  });
  return el;
}
export function select(options, value, onChange, attrs = {}) {
  const s = h('select', { ...attrs }, options.map(([v, label]) => h('option', { value: v, selected: v === value }, label)));
  s.value = value ?? '';
  s.addEventListener('change', () => onChange(s.value));
  s.addEventListener('pointerdown', (e) => e.stopPropagation());
  return s;
}
