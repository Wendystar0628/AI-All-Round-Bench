// 显示设备（二维部分）：保存各系统提交的显示列表副本，按内容绘制，并把语义标记展开成可访问元素。
// 这里没有任何应用逻辑：窗口次序、命中、焦点都由提交这些列表的程序决定。
import { drawIcon } from './icons.js';
const LATIN = "'NOS Latin','NOS Sans',sans-serif", MONO = "'NOS Mono','NOS Sans',monospace";
const fontCache = new Map(); const font = (w, s, m) => { const k = w + '|' + s + m; let f = fontCache.get(k); if (!f) { f = `${w} ${s}px ${m ? MONO : LATIN}`; fontCache.set(k, f); } return f; };
export class DisplayDevice {
  constructor(scene3d) { this.surf = new Map(); this.views = new Set(); this.sys = new Map([['', { id: 'outer', name: '根系统' }]]); this.three = scene3d; this.ver = 1; if (scene3d) scene3d.device = this; }
  set(name, data) {
    if (data === null) {
      if (name.endsWith('*')) { const p = name.slice(0, -1); for (const k of [...this.surf.keys()]) if (k.startsWith(p)) this.drop(k); } else this.drop(name);
    } else { const s = this.surf.get(name) || {}; s.d = data; s.ver = ++this.ver; s.bmp = s.bmp || null; this.surf.set(name, s); if (this.three && !Array.isArray(data)) this.three.submit(name, data); this.touch(name); }
  }
  drop(name) { if (this.surf.delete(name)) { if (this.three) this.three.remove(name); this.touch(name); } }
  touch(name) { for (const v of this.views) if (v.used.has(name)) v.dirty = true; }
  setTree(tree) { this.sys = new Map([['', { id: 'outer', name: '根系统', st: 'running' }]]); const w = (l, p, par) => { for (const k of l) { const q = p + k.pid + '/'; this.sys.set(q, { id: k.id, name: k.name, st: k.st, parent: par, frozen: false }); w(k.kids || [], q, k.id); } }; w(tree, '', 'outer'); for (const v of this.views) v.dirty = true; }
  sysOf(prefix) { return this.sys.get(prefix); }
  flush() { for (const v of this.views) if (v.dirty) v.render(); }
  leaf(s) { if (s.leafVer === s.ver) return s.leaf; s.leaf = Array.isArray(s.d) && !s.d.includes('S') && !s.d.includes('V'); s.leafVer = s.ver; return s.leaf; }
}
const rr = (c, x, y, w, h, r) => { c.beginPath(); if (r > 0) c.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2)); else c.rect(x, y, w, h); };
// 一个显示视图：根桌面上的一块区域，显示某个路径的内容
export class DisplayView {
  constructor(dev, host, path, o) { // o: {scale():number, input(e), meta}
    this.dev = dev; this.host = host; this.path = path; this.o = o; this.used = new Set(); this.dirty = true; this.w = this.h = 0;
    this.cv = document.createElement('canvas'); this.cv.className = 'dv-canvas'; this.ov = document.createElement('div'); this.ov.className = 'dv-overlay';
    this.ime = document.createElement('textarea'); this.ime.className = 'dv-ime'; this.ime.setAttribute('aria-hidden', 'true'); this.ime.tabIndex = -1; this.ime.autocomplete = 'off'; this.ime.spellcheck = false;
    host.append(this.cv, this.ov, this.ime); this.ctx = this.cv.getContext('2d'); this.ctx.fontKerning = 'none'; dev.views.add(this);
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(host); this.bind(); this.resize();
  }
  dispose() { this.dev.views.delete(this); this.ro.disconnect(); this.cv.width = this.cv.height = 1; this.cv.remove(); this.ov.remove(); this.ime.remove(); }
  resize() {
    const s = this.o.scale(), dpr = devicePixelRatio || 1, cw = this.host.clientWidth, ch = this.host.clientHeight; if (!cw || !ch) return;
    const w = cw / s, h = ch / s, pw = Math.round(cw * dpr), ph = Math.round(ch * dpr); if (pw === this.cv.width && ph === this.cv.height && s === this.s) return;
    this.w = w; this.h = h; this.s = s; this.k = s * dpr; this.cv.width = pw; this.cv.height = ph; this.o.resized && this.o.resized(Math.floor(w), Math.floor(h)); this.render();
  }
  render() {
    if (!this.w || !this.host.isConnected) return; this.dirty = false; this.used = new Set(); const c = this.ctx; c.setTransform(this.k, 0, 0, this.k, 0, 0); c.fontKerning = 'none'; c.clearRect(0, 0, this.w, this.h);
    const root = { kids: [] }; this.stack = [{ node: root, x: 0, y: 0 }]; const i = this.path.lastIndexOf('/') + 1; const prefix = this.path.slice(0, i);
    this.paint(this.path, 0, 0, this.w, this.h, { sys: this.o.sys ? this.o.sys() : (this.dev.sysOf(prefix) || {}).id, win: this.o.win || '', prefix }, [0, 0, this.w, this.h]);
    reconcile(this.ov, root.kids, this.s);
  }
  paint(name, X, Y, W, H, cx, clip) {
    this.used.add(name); let s = this.dev.surf.get(name); if (!s && name.endsWith('p')) { const alt = name.slice(0, -1); this.used.add(alt); s = this.dev.surf.get(alt); }
    if (!s || !Array.isArray(s.d)) return; const c = this.ctx, dev = this.dev, cl = clip.slice(); cl[0] = Math.max(clip[0], X); cl[1] = Math.max(clip[1], Y); cl[2] = Math.min(clip[2], X + W); cl[3] = Math.min(clip[3], Y + H); if (cl[2] <= cl[0] || cl[3] <= cl[1]) return;
    if (dev.leaf(s)) { // 没有嵌套内容的表面缓存成位图，内容不变时直接贴图
      const pw = Math.max(1, Math.round(W * this.k)), ph = Math.max(1, Math.round(H * this.k)), key = s.ver + '|' + pw + 'x' + ph + '|' + this.k; s.bmp = s.bmp || new Map(); const slot = this.path; let b = s.bmp.get(slot);
      if (!b || b.key !== key) { if (!b) { b = { cv: document.createElement('canvas') }; if (s.bmp.size > 3) s.bmp.clear(); s.bmp.set(slot, b); } if (b.cv.width !== pw || b.cv.height !== ph) { b.cv.width = pw; b.cv.height = ph; } const q = b.cv.getContext('2d'); q.setTransform(1, 0, 0, 1, 0, 0); q.clearRect(0, 0, pw, ph); q.setTransform(this.k, 0, 0, this.k, 0, 0); q.fontKerning = 'none'; b.key = key; b.marks = null; const save = this.ctx; this.ctx = q; this.exec(s.d, 0, 0, W, H, cx, [0, 0, W, H], true); this.ctx = save; }
      c.save(); c.beginPath(); c.rect(X, Y, W, H); c.clip(); c.drawImage(b.cv, 0, 0, pw, ph, X, Y, pw / this.k, ph / this.k); c.restore(); this.exec(s.d, X, Y, W, H, cx, cl, false, true); return;
    }
    c.save(); c.beginPath(); c.rect(X, Y, W, H); c.clip(); c.translate(X, Y); this.exec(s.d, X, Y, W, H, cx, cl); c.restore();
  }
  // 执行显示列表。noMarks 只画图形；onlyMarks 只产生语义元素
  exec(d, X, Y, W, H, cx, clip0, noMarks, onlyMarks) {
    const c = this.ctx, n = d.length, clips = []; let clip = clip0; const st = this.stack;
    for (let i = 0; i < n;) {
      const op = d[i];
      switch (op) {
        case 'R': if (!onlyMarks) { const w = d[i + 3], h = d[i + 4]; if (w > 0 && h > 0) { c.fillStyle = d[i + 5]; if (d[i + 6] > 0) { rr(c, d[i + 1], d[i + 2], w, h, d[i + 6]); c.fill(); } else c.fillRect(d[i + 1], d[i + 2], w, h); } } i += 7; break;
        case 'B': if (!onlyMarks) { const lw = d[i + 7], w = d[i + 3] - lw, h = d[i + 4] - lw; if (w > 0 && h > 0) { c.strokeStyle = d[i + 5]; c.lineWidth = lw; rr(c, d[i + 1] + lw / 2, d[i + 2] + lw / 2, w, h, d[i + 6]); c.stroke(); } } i += 8; break;
        case 'G': if (!onlyMarks) { const [x, y, w, h, a, b, v, r] = d.slice(i + 1, i + 9); const g = v ? c.createLinearGradient(0, y, 0, y + h) : c.createLinearGradient(x, 0, x + w, 0); g.addColorStop(0, a); g.addColorStop(1, b); c.fillStyle = g; rr(c, x, y, w, h, r); c.fill(); } i += 9; break;
        case 'T': if (!onlyMarks) this.text(c, d[i + 1], d[i + 2], d[i + 3], d[i + 4], d[i + 5], d[i + 6], d[i + 7], d[i + 8]); i += 9; break;
        case 'M': if (!onlyMarks) this.mono(c, d[i + 1], d[i + 2], d[i + 3], d[i + 4], d[i + 5], d[i + 6]); i += 7; break;
        case 'L': if (!onlyMarks) { c.strokeStyle = d[i + 5]; c.lineWidth = d[i + 6]; const o = d[i + 6] === 1 ? 0.5 : 0, vx = d[i + 1] === d[i + 3] ? o : 0, vy = d[i + 2] === d[i + 4] ? o : 0; c.beginPath(); c.moveTo(d[i + 1] + vx, d[i + 2] + vy); c.lineTo(d[i + 3] + vx, d[i + 4] + vy); c.stroke(); } i += 7; break;
        case 'P': if (!onlyMarks) { const p = d[i + 1]; if (p && p.length > 3) { c.beginPath(); c.moveTo(p[0], p[1]); for (let j = 2; j < p.length; j += 2) c.lineTo(p[j], p[j + 1]); if (d[i + 5]) c.closePath(); if (d[i + 2]) { c.fillStyle = d[i + 2]; c.fill(); } if (d[i + 3]) { c.strokeStyle = d[i + 3]; c.lineWidth = d[i + 4]; c.lineJoin = 'round'; c.stroke(); } } } i += 6; break;
        case 'C': if (!onlyMarks && d[i + 3] > 0) { c.beginPath(); c.arc(d[i + 1], d[i + 2], d[i + 3], 0, 7); if (d[i + 4]) { c.fillStyle = d[i + 4]; c.fill(); } if (d[i + 5]) { c.strokeStyle = d[i + 5]; c.lineWidth = d[i + 6]; c.stroke(); } } i += 7; break;
        case 'I': if (!onlyMarks) drawIcon(c, d[i + 1], d[i + 2], d[i + 3], d[i + 4], d[i + 5]); i += 6; break;
        case 'H': if (!onlyMarks) { c.save(); c.shadowColor = `rgba(8,18,22,${d[i + 6]})`; c.shadowBlur = 22 * this.k; c.shadowOffsetY = 7 * this.k; c.fillStyle = '#000'; const x = d[i + 1], y = d[i + 2], w = d[i + 3], h = d[i + 4]; c.beginPath(); c.rect(x - 90, y - 90, w + 180, h + 180); c.roundRect(x + 1, y + 1, w - 2, h - 2, d[i + 5]); c.clip('evenodd'); rr(c, x, y, w, h, d[i + 5]); c.fill(); c.restore(); } i += 7; break;
        case 'S': { const x = d[i + 2], y = d[i + 3], w = d[i + 4], h = d[i + 5], nm = cx.prefix + d[i + 1], p2 = nm.slice(0, nm.lastIndexOf('/') + 1); const nested = nm.endsWith('/desk'); if (w > 0 && h > 0) { const node = { k: 's' + d[i + 1], cls: 'srf', x: X + x, y: Y + y, w, h, kids: [], ax: X + x, ay: Y + y }; if (d[i + 1] !== 'wall') { this.put(node, clip); st.push({ node, x: node.px ?? X + x, y: node.py ?? Y + y }); }
          const sy = nested ? this.dev.sysOf(p2) || { id: '' } : null; const c2 = nested ? { sys: sy.id, win: '', prefix: p2, app: 'system' } : { ...cx, prefix: p2 }; c.save(); c.translate(-X, -Y); this.paint(nm, X + x, Y + y, w, h, c2, clip); c.restore(); if (d[i + 1] !== 'wall') st.pop(); } i += 7; break; }
        case 'V': { if (this.dev.three && d[i + 5] > 0 && d[i + 6] > 0) { const a = cx.prefix + d[i + 1], b = cx.prefix + d[i + 2]; this.used.add(a); this.used.add(b); this.dev.three.draw(c, a, b, d[i + 3], d[i + 4], d[i + 5], d[i + 6], this.k); } i += 7; break; }
        case '[': if (!onlyMarks) { c.save(); c.beginPath(); c.rect(d[i + 1], d[i + 2], d[i + 3], d[i + 4]); c.clip(); } clips.push(clip); clip = [Math.max(clip[0], X + d[i + 1]), Math.max(clip[1], Y + d[i + 2]), Math.min(clip[2], X + d[i + 1] + d[i + 3]), Math.min(clip[3], Y + d[i + 2] + d[i + 4])]; i += 5; break;
        case ']': if (clips.length) { if (!onlyMarks) c.restore(); clip = clips.pop(); } i += 1; break;
        case '#': if (!noMarks) { const at = d[i + 8]; const a = { 'data-testid': d[i + 5], 'data-system-id': cx.sys, role: d[i + 6], 'aria-label': d[i + 7] }; if (cx.win) a['data-window-id'] = cx.win; let cur = null; if (at) for (const k in at) { const kk = k[0] === '$' ? k.slice(1) : k; if (kk === 'cur') cur = at[k]; else if (kk === 'win') a['data-window-id'] = cx.sys + ':' + at[k]; else if (/^(data|aria)-/.test(kk)) a[kk] = String(at[k]); } const v = d[i + 9]; const box = d[i + 6] === 'textbox'; if (v !== null) { if (v === 'disabled') a['aria-disabled'] = 'true'; if (!box) a['data-state'] = String(v); } this.put({ x: X + d[i + 1], y: Y + d[i + 2], w: d[i + 3], h: d[i + 4], a, cur, box, v: box ? String(v ?? '') : null, tx: d[i + 6] === 'status' || d[i + 6] === 'alert' || d[i + 6] === 'button' || d[i + 6] === 'listitem' || d[i + 6] === 'option' ? d[i + 7] : null }, clip); } i += 10; break;
        case '{': { const [, wid, app, title, state, at, x, y, w, h] = d.slice(i, i + 10); const a = { 'data-testid': 'app-window', 'data-app-id': app, 'data-system-id': cx.sys, 'data-window-id': cx.sys + ':' + wid, 'data-state': state, role: 'dialog', 'aria-label': title }; if (at) for (const k in at) { const kk = k[0] === '$' ? k.slice(1) : k; if (/^data-/.test(kk)) a[kk] = String(at[k]); } if (state === 'minimized') a.hidden = ''; const node = { k: 'w' + wid, cls: 'awin', x: X + x, y: Y + y, w, h, a, kids: [], ax: X + x, ay: Y + y }; if (!noMarks) this.put(node, clip, true); st.push({ node, x: X + x, y: Y + y, cx }); cx = { ...cx, win: cx.sys + ':' + wid }; i += 10; break; }
        case '}': { const p = st.pop(); if (p && p.cx) cx = p.cx; i += 1; break; }
        case 'i': i += 3; break;
        default: i++;
      }
    }
    while (clips.length) { if (!onlyMarks) c.restore(); clips.pop(); }
  }
  put(n, clip, always) {
    const x0 = Math.max(n.x, clip[0]), y0 = Math.max(n.y, clip[1]), x1 = Math.min(n.x + n.w, clip[2]), y1 = Math.min(n.y + n.h, clip[3]); if (!always && (x1 - x0 < 2 || y1 - y0 < 2)) return;
    const top = this.stack[this.stack.length - 1]; n.px = always ? n.x : x0; n.py = always ? n.y : y0; n.rx = n.px - top.x; n.ry = n.py - top.y; n.rw = always ? n.w : x1 - x0; n.rh = always ? n.h : y1 - y0; top.node.kids.push(n);
  }
  text(c, x, y, s, size, color, wt, al, mw) {
    if (s === null || s === undefined) return; s = String(s); c.font = font(wt, size); c.fillStyle = color; c.textBaseline = 'alphabetic'; c.textAlign = al === 1 ? 'center' : al === 2 ? 'right' : 'left';
    if (mw > 0) { let w = c.measureText(s).width; if (w > mw) { let lo = 0, hi = s.length; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (c.measureText(s.slice(0, m) + '…').width <= mw) lo = m; else hi = m - 1; } s = s.slice(0, lo) + '…'; } } c.fillText(s, x, y + size * 0.352);
  }
  mono(c, x, y, s, size, color, wt) { // 等宽网格：西文一格，汉字两格
    c.fillStyle = color; c.textAlign = 'left'; c.textBaseline = 'alphabetic'; const cw = size * 0.6, by = y + size * 0.35; let i = 0, col = 0; const n = s.length;
    while (i < n) { let j = i; while (j < n && s.charCodeAt(j) < 0x2e80) j++; if (j > i) { c.font = font(wt, size, 1); c.fillText(s.slice(i, j), x + col * cw, by); col += j - i; i = j; } else { c.font = font(wt, size); c.fillText(s[i], x + col * cw + cw - size / 2, by); col += 2; i++; } }
  }
  // ---------- 原始输入：只换算到本视图坐标，不判断命中
  bind() {
    const h = this.host, pos = e => { const r = h.getBoundingClientRect(); return { x: (e.clientX - r.left) / this.s, y: (e.clientY - r.top) / this.s }; };
    const mod = e => ({ shift: e.shiftKey, ctrl: e.ctrlKey || e.metaKey, alt: e.altKey }), send = o => this.o.input(o);
    h.addEventListener('pointerdown', e => { e.preventDefault(); this.focus(e); h.setPointerCapture(e.pointerId); this.down = true; send({ k: 'down', b: e.button, ...pos(e), ...mod(e) }); });
    h.addEventListener('pointermove', e => { if (this.o.dragging && this.o.dragging()) return; const p = pos(e); this.last = p; send({ k: 'move', ...p, ...mod(e) }); });
    h.addEventListener('pointerup', e => { if (!this.down) return; this.down = false; send({ k: 'up', b: e.button, ...pos(e), ...mod(e) }); });
    h.addEventListener('pointercancel', e => { if (this.down) { this.down = false; send({ k: 'up', b: 0, ...(this.last || pos(e)), ...mod(e) }); } });
    h.addEventListener('pointerleave', () => { if (!this.down) send({ k: 'leave' }); });
    h.addEventListener('dblclick', e => send({ k: 'dbl', b: 0, ...pos(e), ...mod(e) })); h.addEventListener('contextmenu', e => e.preventDefault());
    h.addEventListener('wheel', e => { e.preventDefault(); const f = e.deltaMode === 1 ? 32 : 1; send({ k: 'wheel', dy: e.deltaY * f / this.s, dx: e.deltaX * f / this.s, ...pos(e), ...mod(e) }); }, { passive: false });
    h.addEventListener('keydown', e => {
      if (e.isComposing || e.keyCode === 229) return; const m = mod(e); if (['Shift', 'Control', 'Alt', 'Meta', 'CapsLock'].includes(e.key)) return;
      if (m.ctrl && e.key.toLowerCase() === 'v') return; e.stopPropagation(); e.preventDefault();
      if (e.key.length === 1 && !m.ctrl && !m.alt) send({ k: 'text', text: e.key, ...m }); else send({ k: 'key', key: e.key.length === 1 ? e.key.toLowerCase() : e.key, ...m });
    });
    h.addEventListener('paste', e => { e.preventDefault(); e.stopPropagation(); const t = e.clipboardData.getData('text/plain'); if (t) send({ k: 'paste', text: t }); });
    this.ime.addEventListener('compositionend', e => { if (e.data) send({ k: 'text', text: e.data }); this.ime.value = ''; });
    this.ime.addEventListener('input', e => { if (e.isComposing) return; const v = this.ime.value; this.ime.value = ''; if (v) send({ k: v.length > 1 ? 'paste' : 'text', text: v }); });
    this.ov.addEventListener('input', e => { const el = e.target, r = el.getBoundingClientRect(); const p = pos({ clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }); send({ k: 'fill', ...p, text: el.value }); });
  }
  focus(e) { if (e) { const r = this.host.getBoundingClientRect(); this.ime.style.left = e.clientX - r.left + 'px'; this.ime.style.top = e.clientY - r.top + 'px'; } this.ime.focus({ preventScroll: true }); }
}
// 语义元素对账：按键值或次序复用，变化时才写 DOM
function reconcile(host, nodes, s) {
  const old = host._k || new Map(), now = new Map(); let i = 0;
  for (const n of nodes) {
    const key = n.k || (n.box ? 'b' : 'm') + i; let el = old.get(key); if (!el) { el = document.createElement(n.box ? 'textarea' : 'div'); el.className = n.cls || (n.box ? 'mk box' : 'mk'); if (n.box) { el.spellcheck = false; el.tabIndex = -1; } } now.set(key, el); old.delete(key);
    if (host.childNodes[i] !== el) host.insertBefore(el, host.childNodes[i] || null);
    const st = `left:${(n.rx * s).toFixed(1)}px;top:${(n.ry * s).toFixed(1)}px;width:${(n.rw * s).toFixed(1)}px;height:${(n.rh * s).toFixed(1)}px${n.cur ? ';cursor:' + n.cur : ''}`; if (el._s !== st) { el._s = st; el.style.cssText = st; }
    if (n.a) { const p = el._a || {}; for (const k in n.a) if (p[k] !== n.a[k]) el.setAttribute(k, n.a[k]); for (const k in p) if (!(k in n.a)) el.removeAttribute(k); el._a = n.a; }
    if (n.box) { if (el.value !== n.v) el.value = n.v; } else if (n.tx != null) { if (el._t !== n.tx) { el._t = n.tx; el.textContent = n.tx; } } else if (el._t) { el._t = null; el.textContent = ''; }
    if (n.kids) reconcile(el, n.kids, s); i++;
  }
  for (const el of old.values()) el.remove(); host._k = now;
}
