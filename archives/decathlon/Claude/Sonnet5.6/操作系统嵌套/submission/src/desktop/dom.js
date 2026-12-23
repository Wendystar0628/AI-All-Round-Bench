// DOM 小工具与图标
import { ICONS } from './icons.js';

export function h(tag, props, ...children) {
  const el = document.createElement(tag);
  for (const k in props || {}) {
    const v = props[k];
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k === 'style') Object.assign(el.style, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'value') el.value = v;
    else if (k === 'checked' || k === 'disabled' || k === 'selected') el[k] = !!v;
    else el.setAttribute(k, v === true ? 'true' : v);
  }
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c.nodeType ? c : document.createTextNode(String(c)));
  }
  return el;
}

export function icon(name, size = 16) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', size);
  svg.setAttribute('height', size);
  svg.setAttribute('class', 'ic');
  svg.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', ICONS[name] || ICONS.file);
  p.setAttribute('fill-rule', 'evenodd');
  p.setAttribute('fill', 'currentColor');
  svg.append(p);
  return svg;
}

export function button(label, opts = {}, ...rest) {
  const el = h('button', {
    class: 'btn' + (opts.primary ? ' primary' : '') + (opts.danger ? ' danger' : '') + (opts.ghost ? ' ghost' : '') + (opts.class ? ' ' + opts.class : ''),
    type: 'button', 'data-testid': opts.testid, title: opts.title || null, 'aria-label': opts.title || label || null,
    disabled: opts.disabled, onclick: opts.onclick,
  }, opts.icon ? icon(opts.icon, opts.iconSize || 15) : null, label ? h('span', { text: label }) : null, ...rest);
  for (const k in opts.attrs || {}) el.setAttribute(k, opts.attrs[k]);
  return el;
}

export const clear = (el) => { el.textContent = ''; return el; };

export function fmtBytes(n) {
  if (n === null || n === undefined) return '—';
  if (n < 1024) return Math.round(n) + ' B';
  if (n < 1048576) return (n / 1024).toFixed(1) + ' KB';
  return (n / 1048576).toFixed(1) + ' MB';
}

export function fmtNum(n) {
  if (n === null || n === undefined) return '—';
  if (n < 10000) return String(Math.round(n));
  if (n < 10000000) return (n / 1000).toFixed(1) + 'k';
  return (n / 1e6).toFixed(1) + 'M';
}

const pad = (n) => String(n).padStart(2, '0');
// 根系统时间已经按本地时区偏移，用 UTC 读取
export function clockText(ms, seconds = true) {
  const d = new Date(ms);
  return pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes()) + (seconds ? ':' + pad(d.getUTCSeconds()) : '');
}
export function dateText(ms) {
  const d = new Date(ms);
  return d.getUTCFullYear() + '/' + pad(d.getUTCMonth() + 1) + '/' + pad(d.getUTCDate());
}
