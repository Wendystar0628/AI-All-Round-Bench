/* 根系统界面工具：DOM 构造、图标、通知与对话框。 */
(function (root) {
  'use strict';
  const D = root.NSDisplay;

  function h(tag, attrs, children) {
    const el = document.createElement(tag);
    if (attrs) {
      for (const k of Object.keys(attrs)) {
        const v = attrs[k];
        if (v === undefined || v === null || v === false) continue;
        if (k === 'class') el.className = v;
        else if (k === 'style') el.style.cssText = v;
        else if (k === 'text') el.textContent = v;
        else if (k === 'html') el.innerHTML = v;
        else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
        else el.setAttribute(k, v === true ? '' : v);
      }
    }
    if (children !== undefined && children !== null) {
      const arr = Array.isArray(children) ? children : [children];
      for (const c of arr) {
        if (c === null || c === undefined || c === false) continue;
        el.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
      }
    }
    return el;
  }

  const iconCache = new Map();
  function icon(name, size) {
    size = size || 24;
    const key = name + '@' + size;
    let url = iconCache.get(key);
    if (!url) {
      const c = document.createElement('canvas');
      const dpr = 2;
      c.width = size * dpr; c.height = size * dpr;
      const ctx = c.getContext('2d');
      ctx.scale(dpr, dpr);
      D.drawIcon(ctx, name, 0, 0, size);
      url = c.toDataURL();
      iconCache.set(key, url);
    }
    const img = document.createElement('img');
    img.src = url;
    img.width = size; img.height = size;
    img.style.cssText = 'width:' + size + 'px;height:' + size + 'px;flex:0 0 auto;';
    img.alt = '';
    img.draggable = false;
    return img;
  }

  function fmtTime(t) {
    const s = Math.floor(t);
    const hh = Math.floor(s / 3600) % 24, mm = Math.floor((s % 3600) / 60), ss = s % 60;
    return String(hh).padStart(2, '0') + ':' + String(mm).padStart(2, '0') + ':' + String(ss).padStart(2, '0');
  }
  function fmtSize(n) {
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
    return (n / 1024 / 1024).toFixed(2) + ' MB';
  }
  function fmtNum(n) {
    if (n === null || n === undefined) return '';
    const v = Math.round(n * 100) / 100;
    return String(v);
  }

  const UI = { h, icon, fmtTime, fmtSize, fmtNum };

  // 模态对话框：返回 Promise<按钮值>
  UI.dialog = function (opts) {
    return new Promise((resolve) => {
      const mask = h('div', { class: 'modal-mask', 'data-testid': 'dialog' });
      const btns = h('div', { class: 'modal-btns' });
      const box = h('div', { class: 'modal' }, [h('h3', { text: opts.title || '' }), h('p', { text: opts.text || '' }), btns]);
      if (opts.input !== undefined) {
        const inp = h('input', { class: 'input', value: opts.input, 'data-testid': 'dialog-input', style: 'width:100%;margin-top:0.5rem;' });
        box.insertBefore(inp, btns);
        setTimeout(() => { inp.focus(); inp.select(); }, 20);
        opts._input = inp;
      }
      const done = (v) => {
        if (mask.parentNode) mask.parentNode.removeChild(mask);
        document.removeEventListener('keydown', onKey, true);
        resolve(v);
      };
      const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); done(null); } };
      document.addEventListener('keydown', onKey, true);
      for (const b of (opts.buttons || [{ label: '确定', value: 'ok', primary: true }])) {
        btns.appendChild(h('button', {
          class: 'btn' + (b.primary ? ' primary' : '') + (b.danger ? ' danger' : ''),
          'data-testid': 'dialog-' + b.value, text: b.label,
          onclick: () => done(opts._input ? { value: b.value, text: opts._input.value } : b.value)
        }));
      }
      mask.addEventListener('mousedown', (e) => { if (e.target === mask && opts.dismissable !== false) done(null); });
      mask.appendChild(box);
      (document.getElementById('os-root') || document.body).appendChild(mask);
    });
  };

  // 右键菜单
  UI.contextMenu = function (x, y, items, container) {
    UI.closeMenu();
    const el = h('div', { class: 'ctx-menu', 'data-testid': 'context-menu' });
    for (const it of items) {
      if (it.sep) { el.appendChild(h('div', { class: 'ctx-sep' })); continue; }
      el.appendChild(h('div', {
        class: 'ctx-item', 'data-testid': 'context-item', text: it.label,
        onclick: (e) => { e.stopPropagation(); UI.closeMenu(); it.action && it.action(); }
      }));
    }
    el.style.left = x + 'px'; el.style.top = y + 'px';
    container.appendChild(el);
    UI._menu = el;
    const off = (e) => {
      if (el.contains(e.target)) return;
      UI.closeMenu();
      window.removeEventListener('mousedown', off, true);
    };
    setTimeout(() => window.addEventListener('mousedown', off, true), 0);
    return el;
  };
  UI.closeMenu = function () {
    if (UI._menu && UI._menu.parentNode) UI._menu.parentNode.removeChild(UI._menu);
    UI._menu = null;
  };

  root.UI = UI;
})(typeof window !== 'undefined' ? window : globalThis);
