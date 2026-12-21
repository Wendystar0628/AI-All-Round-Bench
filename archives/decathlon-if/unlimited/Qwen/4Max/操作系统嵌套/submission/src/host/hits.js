'use strict';
// 命中层：把程序显示列表中的 hit 区域呈现为带稳定 data-testid 的透明 DOM 控件。
// 控件不改变命中判断：子系统桌面中真实指针事件冒泡到既有输入处理器，由窗口管理
// 程序决定遮挡、焦点与路由；这里只为自动化提供稳定标识，并支持程序化 click()。

class HitLayer {
  constructor(container, opts) {
    this.opts = opts || {};
    this.el = document.createElement('div');
    this.el.className = 'hit-layer';
    this.el.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:' + (this.opts.z || 5500) + ';';
    container.appendChild(this.el);
    this.sig = '';
  }
  // hits: [{x,y,w,h,id,label,attrs}]
  // opts.mode: 'bubble'（真实事件冒泡，仅补发程序化 click）| 'forward'（转发到 forward 回调）
  update(hits, forward) {
    hits = hits || [];
    const sig = JSON.stringify(hits.map(h => [h.id, h.x, h.y, h.w, h.h, h.attrs || null, h.label || '']));
    if (sig === this.sig) return;
    this.sig = sig;
    this.el.innerHTML = '';
    const mode = this.opts.mode || 'bubble';
    const captureEl = this.opts.captureEl || null;
    for (const h of hits) {
      if (!h.id) continue;
      const b = document.createElement('button');
      b.className = 'hit-btn';
      b.type = 'button';
      b.tabIndex = -1;
      b.dataset.testid = h.id;
      if (this.opts.systemId) b.dataset.systemId = this.opts.systemId;
      if (this.opts.windowId !== undefined && this.opts.windowId !== null) b.dataset.windowId = String(this.opts.windowId);
      if (this.opts.appId) b.dataset.appId = this.opts.appId;
      if (h.attrs) for (const k of Object.keys(h.attrs)) b.dataset[k] = String(h.attrs[k]);
      b.setAttribute('aria-label', h.label || h.id);
      b.style.cssText = 'position:absolute;pointer-events:auto;background:transparent;border:none;padding:0;margin:0;cursor:pointer;outline:none;'
        + 'left:' + h.x + 'px;top:' + h.y + 'px;width:' + h.w + 'px;height:' + h.h + 'px;';
      const center = () => ({ x: h.x + h.w / 2, y: h.y + h.h / 2 });
      const extraOf = e => ({ button: e.button || 0, buttons: e.buttons || 0, shift: e.shiftKey, ctrl: e.ctrlKey, alt: e.altKey, meta: e.metaKey });
      if (mode === 'forward') {
        const local = e => {
          const r = b.getBoundingClientRect();
          if (r.width < 1 || r.height < 1) return center();
          return { x: h.x + (e.clientX - r.left) * (h.w / r.width), y: h.y + (e.clientY - r.top) * (h.h / r.height) };
        };
        b.addEventListener('pointerdown', e => {
          e.stopPropagation(); e.preventDefault();
          const p = local(e);
          forward('pointer_down', p.x, p.y, extraOf(e), e);
          if (captureEl && captureEl.setPointerCapture) { try { captureEl.setPointerCapture(e.pointerId); } catch (err) { } }
        });
        b.addEventListener('dblclick', e => { e.stopPropagation(); const p = local(e); forward('dblclick', p.x, p.y, extraOf(e), e); });
        b.addEventListener('wheel', e => { e.preventDefault(); e.stopPropagation(); const p = local(e); forward('wheel', p.x, p.y, { dx: e.deltaX, dy: e.deltaY }, e); }, { passive: false });
        b.addEventListener('contextmenu', e => e.preventDefault());
        b.addEventListener('click', e => {
          if (e.detail === 0) {
            const p = center();
            const ex = { button: 0, buttons: 1 };
            forward('pointer_down', p.x, p.y, ex, e);
            forward('pointer_up', p.x, p.y, { button: 0, buttons: 0 }, e);
            if (h.dbl) {
              forward('pointer_down', p.x, p.y, ex, e);
              forward('pointer_up', p.x, p.y, { button: 0, buttons: 0 }, e);
              forward('dblclick', p.x, p.y, { button: 0, buttons: 0 }, e);
            }
          }
        });
      } else {
        // bubble：真实指针/滚轮/双击事件冒泡到桌面输入处理器；仅程序化 click 补发
        b.addEventListener('click', e => {
          if (e.detail === 0) {
            const p = center();
            forward('pointer_down', p.x, p.y, { button: 0, buttons: 1 }, e);
            forward('pointer_up', p.x, p.y, { button: 0, buttons: 0 }, e);
            if (h.dbl) forward('dblclick', p.x, p.y, { button: 0, buttons: 0 }, e);
          }
        });
        b.addEventListener('contextmenu', e => { /* 交由桌面处理 */ });
      }
      this.el.appendChild(b);
    }
  }
  destroy() { this.el.remove(); }
}

function extractHits(list) {
  if (!list) return [];
  const out = [];
  for (const it of list) if (it && it.op === 'hit') out.push(it);
  return out;
}

module.exports = { HitLayer, extractHits };
