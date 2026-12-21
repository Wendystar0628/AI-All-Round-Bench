/* DOM 辅助 */
(function () {
  'use strict';
  const FM = window.FM;
  const D = FM.DOM = {};
  D.el = function (tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined && text !== null) e.textContent = text;
    return e;
  };
  D.add = function (parent, tag, cls, text) { const e = D.el(tag, cls, text); parent.appendChild(e); return e; };
  D.clear = function (e) { while (e.firstChild) e.removeChild(e.firstChild); };
  D.on = function (e, ev, fn, opt) { e.addEventListener(ev, fn, opt); return e; };
  D.svg = function (tag, attrs) {
    const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
    if (attrs) for (const k in attrs) e.setAttribute(k, attrs[k]);
    return e;
  };
  D.icon = function (name) {
    const p = {
      eye: 'M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z M12 15a3 3 0 100-6 3 3 0 000 6z',
      eyeOff: 'M3 3l18 18M4 12c2-3.5 5-5.5 8-5.5 3 0 6 2 8 5.5-1.2 2-2.8 3.6-4.5 4.5M9.5 9.6a3 3 0 004.2 4.2',
      lock: 'M6 11h12v9H6z M8.5 11V8a3.5 3.5 0 017 0v3',
      cube: 'M12 2l8.5 4.8v9.6L12 21l-8.5-4.6V6.8z M12 11l8.5-4.2 M12 11v10 M12 11L3.5 6.8',
      blur: 'M12 3a9 9 0 109 9 M12 7a5 5 0 105 5 M12 11a1 1 0 100 2',
      select: 'M5 3l13 8-5.5 1.2L16 19l-2.6 1.2-3.4-6.6L5 18z',
      hand: 'M8 12V5.5a1.5 1.5 0 013 0V11 M11 10V4.5a1.5 1.5 0 013 0V11 M14 10.5V6a1.5 1.5 0 013 0v8.5c0 3.5-2.5 6-6 6s-5-2-6.5-5L3 12.5a1.5 1.5 0 012.6-1.4L8 13',
      pen: 'M4 20l1.5-5L16 4.5a2 2 0 013 3L8.5 18z M14.5 6l3 3',
      rect: 'M4 6h16v12H4z',
      ellipse: 'M12 5c4.4 0 8 3.1 8 7s-3.6 7-8 7-8-3.1-8-7 3.6-7 8-7z',
      text: 'M5 5h14v3h-5.5v11h-3V8H5z',
      anchor: 'M12 4v16 M5 12h14 M12 4a2 2 0 100-.01 M12 20a2 2 0 100-.01 M4 12a2 2 0 100-.01 M20 12a2 2 0 100-.01',
      pin: 'M12 21v-7 M8 4h8l-1 5 3 3v2H6v-2l3-3z',
      camera: 'M4 8h10v9H4z M14 11l6-3v9l-6-3z',
      orbit: 'M12 4a8 8 0 100 16 8 8 0 000-16z M12 4c2.5 2.5 2.5 13.5 0 16 M4 12h16',
      zoom: 'M11 4a7 7 0 100 14 7 7 0 000-14z M16 16l5 5',
      play: 'M7 4l13 8-13 8z',
      pause: 'M7 4h4v16H7z M13 4h4v16h-4z',
      prev: 'M6 5h2.5v14H6z M19 5v14L9 12z',
      next: 'M15.5 5H18v14h-2.5z M5 5l10 7-10 7z',
      loop: 'M4 12a8 8 0 0113.7-5.7L20 8 M20 4v4h-4 M20 12a8 8 0 01-13.7 5.7L4 16 M4 20v-4h4',
      plus: 'M12 5v14 M5 12h14',
      trash: 'M5 7h14 M9 7V4h6v3 M7 7l1 13h8l1-13',
      copy: 'M8 8h11v12H8z M5 16V4h11',
      up: 'M12 5l7 9H5z',
      down: 'M12 19L5 10h14z',
      magnet: 'M6 4v8a6 6 0 0012 0V4h-4v8a2 2 0 01-4 0V4z',
      key: 'M12 4l7 8-7 8-7-8z',
      stopwatch: 'M10 3h4 M12 3v3 M12 7a7.5 7.5 0 100 15 7.5 7.5 0 000-15z M12 10v4.5l3 2',
      expr: 'M5 8c3-3 6 3 9 0s5-3 5-3 M5 16c3-3 6 3 9 0s5-3 5-3',
      node: 'M5 6h5v4H5z M14 14h5v4h-5z M10 8h2a2 2 0 012 2v4',
      layers: 'M12 3l9 5-9 5-9-5z M3 13l9 5 9-5',
      graph: 'M4 20V10 M10 20V4 M16 20v-8 M22 20H2',
      speed: 'M4 18a8 8 0 1116 0 M12 18l4-6',
      fx: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z',
      undo: 'M9 7L4 12l5 5 M4 12h10a6 6 0 010 12h-2',
      redo: 'M15 7l5 5-5 5 M20 12H10a6 6 0 000 12h2',
      save: 'M5 4h11l3 3v13H5z M8 4v5h7V4 M8 20v-6h8v6',
      folder: 'M3 7h6l2 2h10v10H3z',
      sound: 'M4 10v4h3l5 4V6L7 10z M15.5 9a4 4 0 010 6 M18 6.5a8 8 0 010 11',
      three: 'M12 3l8 4.5v9L12 21l-8-4.5v-9z M12 12l8-4.5 M12 12v9 M12 12L4 7.5',
      mask: 'M4 5h16v14H4z M12 8a4 4 0 100 8 4 4 0 000-8z',
    };
    const s = D.svg('svg', { viewBox: '0 0 24 24', width: 16, height: 16, class: 'ico' });
    const path = D.svg('path', { d: p[name] || p.rect, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.7, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
    s.appendChild(path);
    return s;
  };
  D.btn = function (parent, icon, title, cls) {
    const b = D.add(parent, 'button', 'ibtn ' + (cls || ''), null);
    b.title = title || '';
    if (icon) b.appendChild(D.icon(icon));
    return b;
  };
  D.menu = function (items, x, y, cb) { // 简单弹出菜单
    const old = document.querySelector('.ctxmenu');
    if (old) old.remove();
    const m = D.add(document.body, 'div', 'ctxmenu');
    items.forEach((it) => {
      if (it.sep) { D.add(m, 'div', 'sep'); return; }
      const e = D.add(m, 'div', 'mi' + (it.disabled ? ' dis' : ''));
      D.add(e, 'span', 'mi-l', it.label);
      if (it.key) D.add(e, 'span', 'mi-k', it.key);
      if (it.sub) { D.add(e, 'span', 'mi-a', '▸'); D.on(e, 'mouseenter', () => { const r = e.getBoundingClientRect(); show(it.sub, r.right, r.top); }); }
      else D.on(e, 'click', (ev) => { ev.stopPropagation(); m.remove(); cb && cb(it); it.fn && it.fn(); });
    });
    const place = () => { const r = m.getBoundingClientRect(); m.style.left = Math.min(x, innerWidth - r.width - 6) + 'px'; m.style.top = Math.min(y, innerHeight - r.height - 6) + 'px'; };
    place();
    function show(list, sx, sy) { const old2 = document.querySelector('.ctxmenu.sub'); if (old2) old2.remove(); const m2 = D.add(document.body, 'div', 'ctxmenu sub'); list.forEach((it) => { const e = D.add(m2, 'div', 'mi'); D.add(e, 'span', 'mi-l', it.label); if (it.key) D.add(e, 'span', 'mi-k', it.key); D.on(e, 'click', (ev) => { ev.stopPropagation(); m.remove(); m2.remove(); cb && cb(it); it.fn && it.fn(); }); }); m2.style.left = Math.min(sx, innerWidth - 220) + 'px'; m2.style.top = Math.min(sy, innerHeight - m2.offsetHeight - 6) + 'px'; }
    const close = (ev) => { if (!m.contains(ev.target)) { m.remove(); document.removeEventListener('mousedown', close, true); } };
    setTimeout(() => document.addEventListener('mousedown', close, true), 0);
    return m;
  };
  D.prompt = function (title, def, cb) {
    const ov = D.add(document.body, 'div', 'modal');
    const box = D.add(ov, 'div', 'modal-box');
    D.add(box, 'div', 'modal-title', title);
    const inp = D.add(box, 'input', 'modal-input'); inp.value = def === undefined ? '' : def;
    const row = D.add(box, 'div', 'modal-row');
    const ok = D.add(row, 'button', 'btn primary', '确定'), cancel = D.add(row, 'button', 'btn', '取消');
    const done = (v) => { ov.remove(); if (v !== null) cb(v); };
    D.on(ok, 'click', () => done(inp.value));
    D.on(cancel, 'click', () => done(null));
    D.on(inp, 'keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') done(inp.value); if (e.key === 'Escape') done(null); });
    setTimeout(() => { inp.focus(); inp.select(); }, 10);
  };
  D.confirm = function (title, msg, cb) {
    const ov = D.add(document.body, 'div', 'modal');
    const box = D.add(ov, 'div', 'modal-box');
    D.add(box, 'div', 'modal-title', title);
    D.add(box, 'div', 'modal-msg', msg);
    const row = D.add(box, 'div', 'modal-row');
    const ok = D.add(row, 'button', 'btn primary', '确定'), cancel = D.add(row, 'button', 'btn', '取消');
    D.on(ok, 'click', () => { ov.remove(); cb(true); });
    D.on(cancel, 'click', () => { ov.remove(); cb(false); });
  };
})();
