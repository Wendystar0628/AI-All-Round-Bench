/* 小型 DOM 工具 */
(function (G) {
'use strict';
function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  if (attrs) for (const k in attrs) {
    const v = attrs[k]; if (v == null || v === false) continue;
    if (k === 'class') el.className = v; else if (k === 'style') el.style.cssText = v; else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'tid') el.setAttribute('data-testid', v); else if (k === 'html') el.innerHTML = v; else if (k === 'text') el.textContent = v;
    else if (k.startsWith('d-')) el.setAttribute('data-' + k.slice(2), v); else if (k === 'aria') el.setAttribute('aria-label', v); else if (k in el && k !== 'list') { try { el[k] = v; } catch (e) { el.setAttribute(k, v); } } else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat(3)) { if (c == null || c === false) continue; el.appendChild(typeof c === 'object' ? c : document.createTextNode(String(c))); }
  return el;
}
function ico(name, size, color) {
  const s = G.NOSDisplay.iconSvg(name, size || 16, color || 'currentColor'); s.style.position = 'static'; s.style.display = 'block'; s.style.pointerEvents = 'none';
  const w = h('span', { class: 'ico', style: 'display:inline-flex;width:' + (size || 16) + 'px;height:' + (size || 16) + 'px;flex:none' }); w.appendChild(s); return w;
}
function btn(label, onclick, o) { o = o || {}; const b = h('button', { class: 'btn ' + (o.cls || ''), tid: o.tid, aria: o.aria || label, onclick, title: o.title || '' }, o.icon ? ico(o.icon, 14) : null, label ? h('span', null, label) : null); for (const k in (o.attrs || {})) b.setAttribute(k, o.attrs[k]); if (o.disabled) b.disabled = true; return b; }
function fmtSize(n) { if (n < 1024) return n + ' B'; if (n < 1048576) return (n / 1024).toFixed(1) + ' KB'; return (n / 1048576).toFixed(2) + ' MB'; }
function fmtNum(n) { if (n == null) return '-'; if (n >= 1e6) return (n / 1e6).toFixed(2) + 'M'; if (n >= 1e4) return (n / 1e3).toFixed(1) + 'k'; return String(Math.floor(n)); }
function pad2(n) { return n < 10 ? '0' + n : '' + n; }
function fmtDate(ms) { const d = new Date(ms); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes()); }
function extOf(p) { const b = p.split('/').pop(); const i = b.lastIndexOf('.'); return i > 0 ? b.slice(i).toLowerCase() : ''; }
function baseOf(p) { return p.split('/').pop(); }
function dirOf(p) { const i = p.lastIndexOf('/'); return i <= 0 ? '/' : p.slice(0, i); }
function joinP(a, b) { return a === '/' ? '/' + b : a + '/' + b; }
G.NOSDom = { h, ico, btn, fmtSize, fmtNum, pad2, fmtDate, extOf, baseOf, dirOf, joinP };
})(window);
