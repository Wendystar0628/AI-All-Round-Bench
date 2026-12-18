// DOM 小工具
export function el(tag, attrs = {}, ...children) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(e.style, v);
    else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v);
    else if (k === 'html') e.innerHTML = v;
    else if (v !== null && v !== undefined) e.setAttribute(k, v);
  }
  for (const c of children.flat()) {
    if (c == null) continue;
    e.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
  }
  return e;
}
export function clear(e) { while (e.firstChild) e.removeChild(e.firstChild); }
export function $(sel) { return document.querySelector(sel); }

export function showDialog({ title, body, buttons = [{ label: '确定', primary: true }], width }) {
  return new Promise((resolve) => {
    const root = document.getElementById('modal-root');
    clear(root);
    const bodyEl = el('div', { class: 'modal-body' });
    if (typeof body === 'string') bodyEl.innerHTML = body; else if (body) bodyEl.appendChild(body);
    const foot = el('div', { class: 'modal-foot' });
    const close = (v) => {
      resolve(v);
      // 延迟到微任务之后清理，保证 await 之后仍能读取表单值
      setTimeout(() => { root.classList.remove('open'); clear(root); root.onclick = null; }, 0);
    };
    for (const b of buttons) {
      foot.appendChild(el('button', { class: b.primary ? 'primary' : '', onclick: () => close(b.value !== undefined ? b.value : b.label) }, b.label));
    }
    const modal = el('div', { class: 'modal', style: width ? { width: width + 'px' } : {} },
      el('div', { class: 'modal-title' }, title), bodyEl, foot);
    root.appendChild(modal);
    root.classList.add('open');
    root.onclick = (e) => { if (e.target === root) close(null); };
  });
}

export function confirmDialog(title, text) {
  return showDialog({ title, body: `<div style="line-height:1.8">${text}</div>`, buttons: [{ label: '取消', value: false }, { label: '确定', primary: true, value: true }] });
}

export function promptDialog(title, label, defaultValue = '') {
  return new Promise((resolve) => {
    const input = el('input', { type: 'text', value: defaultValue, style: { width: '100%' } });
    showDialog({
      title,
      body: el('div', { class: 'modal-row' }, el('label', {}, label), input),
      buttons: [{ label: '取消', value: null }, { label: '确定', primary: true, value: '__ok__' }],
    }).then(v => resolve(v === '__ok__' ? input.value : null));
    setTimeout(() => { input.focus(); input.select(); }, 30);
  });
}
