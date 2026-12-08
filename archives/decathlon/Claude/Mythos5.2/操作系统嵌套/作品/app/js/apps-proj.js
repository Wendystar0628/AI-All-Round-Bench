/* 根系统投送窗口：目标桌面上的外框。应用内容、状态与计算属于源系统，这里只显示源系统提交的画面副本并转发输入。*/
(function (G) {
'use strict';
const { h, ico, btn } = G.NOSDom; const NS = G.NS;
class ProjectionApp {
  constructor(desk, win, opts) { this.desk = desk; this.win = win; this.root = desk.root; this.o = opts.o; this.frozen = null; }
  mount(body) {
    const o = this.o; body.classList.add('col'); const el = this.win.el; el.setAttribute('data-source-system-id', o.src); el.setAttribute('data-source-window-id', o.srcwin); el.setAttribute('data-source-app-id', o.appid);
    this.badge = h('span', { class: 'tag', tid: 'projection-source', aria: '来源 ' + o.src + ' ' + o.appid, style: 'background:var(--acc);color:#fff;font-weight:700', text: '来自 ' + o.src, 'd-source-system-id': o.src, 'd-source-window-id': o.srcwin, 'd-source-app-id': o.appid });
    const hdr = h('div', { class: 'toolbar', style: 'padding:3px 8px;gap:8px' }, this.badge, h('span', { class: 'dim', text: o.title + ' · 应用内容归源系统，这里只是外框（移动/缩放/贴靠/最小化由本桌面处理）' }));
    this.content = h('div', { class: 'grow', style: 'position:relative;overflow:hidden;background:#0b1020', tid: 'projection-view', 'd-source-system-id': o.src, 'd-source-window-id': o.srcwin, 'd-source-app-id': o.appid, 'd-system-id': 'outer' });
    this.content.appendChild(this.desk.display.mountSurface(o.src, o.sid)); this.ovl = h('div', { class: 'sysv-ovl', tid: 'projection-frozen', aria: '源已暂停' }); this.content.appendChild(this.ovl); body.append(hdr, this.content);
    this.hook(); this.ro = new ResizeObserver(() => this.sendSize()); this.ro.observe(this.content); this.timer = setInterval(() => this.poll(), 400); this.poll();
    this.onClose = (oo) => { if (oo.src === o.src && oo.srcwin === o.srcwin) { this.srcGone = true; this.win.close(); this.desk.notify('投送已结束', '源窗口 ' + o.src + ' · ' + o.title + ' 已关闭或停止', 'info'); } };
    this.handler = (oo) => this.onClose(oo); this.root.on('proj_close', this.handler);
  }
  destroy() { clearInterval(this.timer); if (this.ro) this.ro.disconnect(); const o = this.o; if (!this.srcGone) { const key = o.src + '|' + o.srcwin; this.root.projs.delete(key); this.root.sendTo(o.src, o.srcpid, { t: 'proj_closed', win: o.srcwin }); } const l = this.root.listeners['proj_close']; if (l) { const i = l.indexOf(this.handler); if (i >= 0) l.splice(i, 1); } }
  coords(e) { const r = this.content.getBoundingClientRect(); const sx = r.width / this.content.clientWidth || 1, sy = r.height / this.content.clientHeight || 1; return { x: (e.clientX - r.left) / sx, y: (e.clientY - r.top) / sy }; }
  fwd(ev, co) { if (this.frozen) return; this.root.pushInput(this.o.src, this.o.srcpid, { t: 'proj_ev', win: this.o.srcwin, ev }, co); }
  hook() {
    const s = this.content;
    const track = () => { if (this.tracking) return; this.tracking = true; const mv = (ev) => { const c = this.coords(ev); this.fwd({ k: 'move', x: c.x, y: c.y, btn: ev.buttons }, 'move'); }; const up = (ev) => { const c = this.coords(ev); this.fwd({ k: 'up', x: c.x, y: c.y, btn: ev.button }); this.tracking = false; window.removeEventListener('pointermove', mv, true); window.removeEventListener('pointerup', up, true); window.removeEventListener('pointercancel', up, true); }; window.addEventListener('pointermove', mv, true); window.addEventListener('pointerup', up, true); window.addEventListener('pointercancel', up, true); };
    s.addEventListener('pointerdown', (e) => { if (e.target.closest('input,textarea')) { const c = this.coords(e); this.fwd({ k: 'down', x: c.x, y: c.y, btn: e.button }); return; } e.preventDefault(); try { s.setPointerCapture(e.pointerId); } catch (x) { } const c = this.coords(e); this.fwd({ k: 'down', x: c.x, y: c.y, btn: e.button, ctrl: e.ctrlKey, shift: e.shiftKey }); if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); track(); });
    s.addEventListener('pointermove', (e) => { if (this.tracking) return; const c = this.coords(e); this.fwd({ k: 'move', x: c.x, y: c.y, btn: e.buttons }, 'move'); });
    s.addEventListener('pointerleave', () => { }); s.addEventListener('wheel', (e) => { const c = this.coords(e); this.fwd({ k: 'wheel', x: c.x, y: c.y, dx: e.deltaX, dy: e.deltaY }, 'wheel'); }, { passive: true }); s.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  onKey(e, dn) { if (this.frozen) return false; if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' ', 'Home', 'Tab'].includes(e.key)) e.preventDefault(); this.fwd({ k: 'key', key: e.key, code: e.code, ctrl: e.ctrlKey, shift: e.shiftKey, alt: e.altKey, dn }); return true; }
  sendSize() { const w = Math.round(this.content.clientWidth), hh = Math.round(this.content.clientHeight); if (w < 40 || hh < 40) return; const k = w + 'x' + hh; if (k === this.lastSz) return; this.lastSz = k; this.root.sendTo(this.o.src, this.o.srcpid, { t: 'proj_sz', win: this.o.srcwin, w, h: hh }); }
  poll() {
    this.sendSize(); const st = this.root.sysFrozen(this.o.src); this.frozen = st.frozen ? st : null;
    if (this.frozen) { this.ovl.className = 'sysv-ovl show'; this.ovl.style.pointerEvents = 'none'; this.ovl.style.background = 'rgba(10,14,30,.5)'; this.ovl.textContent = ''; this.ovl.append(h('div', { style: 'font-size:16px;font-weight:700', text: '应用内容冻结 · 投送控件已禁用' }), h('div', { text: '原因：' + (st.by || st.state) + ' 已暂停/停止（恢复后自动继续）' })); } else this.ovl.className = 'sysv-ovl';
  }
}
G.NOSApps = G.NOSApps || { classes: {} }; G.NOSApps.classes.projection = ProjectionApp;
})(window);
