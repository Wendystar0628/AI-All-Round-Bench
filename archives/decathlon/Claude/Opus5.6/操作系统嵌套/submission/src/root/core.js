// 根桌面核心：与机器线程通信、窗口、菜单、对话框、通知、剪贴板、文件拖放。
import { DisplayDevice, DisplayView } from '../device/display.js'; import { iconSVG } from '../device/icons.js'; import { Scene3D } from '../device/scene3d.js';
export const LV = ['#1b7488', '#bd6417', '#3b7d4d', '#87477f', '#b0402e', '#3f5e9a'], lv = d => LV[d % LV.length];
export const $ = (h, p) => { const t = document.createElement('template'); t.innerHTML = h.trim(); const e = t.content.firstElementChild; if (p) p.append(e); return e; };
export const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const icon = iconSVG, base = p => p.slice(p.lastIndexOf('/') + 1), dir = p => p.lastIndexOf('/') <= 0 ? '/' : p.slice(0, p.lastIndexOf('/')), join = (d, n) => (d === '/' ? '' : d) + '/' + n, ext = p => { const b = base(p), i = b.lastIndexOf('.'); return i <= 0 ? '' : b.slice(i + 1).toLowerCase(); };
export const sizeText = n => n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(1) + ' KB' : n < 1073741824 ? (n / 1048576).toFixed(1) + ' MB' : (n / 1073741824).toFixed(2) + ' GB';
export const numText = n => n >= 1e6 ? (n / 1e6).toFixed(2) + 'M' : n >= 1e4 ? (n / 1e3).toFixed(1) + 'K' : String(Math.round(n));
export const fileIcon = e => e.dir ? (e.path === '/Trash' ? 'trash' : 'folder') : ({ nl: 'code', scene: 'scene', flight: 'record', sheet: 'sheet', snap: 'snap', img: 'chip', dep: 'chip' })[ext(e.name)] || 'doc';
const desk = document.getElementById('desk');
export const OS = { desk, scale: 1, settings: { name: '根系统', wallpaper: 'lake', accent: '#1b7488', scale: 1, dnd: false }, wins: [], z: 10, apps: {}, systems: [], tree: [], notes: [], clips: [], subs: new Map(), procs: new Map(), cfg: {}, shell: null };
OS.three = new Scene3D(); OS.device = new DisplayDevice(OS.three);

// ---------------------------------------------------------------- 机器线程与系统调用
let worker = null, rid = 1; const pending = new Map(), waiting = new Map();
export function startMachine(files) {
  if (worker) worker.terminate(); pending.clear(); waiting.clear(); OS.device.set('*', null); OS.shell = null;
  worker = new Worker(new URL('../machine/worker.js', import.meta.url), { type: 'module' });
  return new Promise((ok, no) => {
    waiting.set('shell', p => { OS.shell = p; ok(p); }); worker.onmessage = e => { const d = e.data; if (d.t === 'panic') { console.error('根内核错误', d.e, d.trace); no(new Error(d.e)); document.getElementById('boot-msg').textContent = '根内核错误：' + d.e; return; } onBatch(d); worker.postMessage({ t: 'ack' }); };
    worker.onerror = e => no(new Error(e.message)); worker.postMessage({ t: 'start', files });
  });
}
export const post = m => worker.postMessage(m);
class Proc { // 根应用背后的系统进程：所有文件与系统操作以它的身份执行
  constructor(pid) { this.pid = pid; this.dead = false; }
  rpc(call, work) { if (this.dead) return Promise.reject(new Error('应用进程已结束')); const id = rid++; return new Promise((ok, no) => { pending.set(id, { ok, no, pid: this.pid }); post({ t: 'proc', pid: this.pid, m: { t: 'rpc', id, call, work } }); }); }
  call(...a) { return this.rpc(a); } work(n) { return this.rpc(null, Math.ceil(n)); }
  tell(...a) { this.rpc(a).catch(() => { }); }
}
export async function openProc(app, name) { const inst = 'i' + rid++; const pid = await OS.shell.call('spawn', '/System/root/shell.nl', { app, inst }, { name, app, notify: true }); return new Promise(ok => { if (OS.procs.has(inst)) ok(OS.procs.get(inst)); else waiting.set(inst, ok); }).then(p => { p.pid = pid; return p; }); }
OS.sys = (...a) => OS.shell.call(...a);
function onBatch(d) {
  OS.stat = { busy: d.busy, steps: d.steps, used: d.used };
  if (d.files.length) window.host.files(d.files);
  for (const [n, b] of d.disp) { OS.device.set(n, b); if (b === null && !n.endsWith('p')) gone(n); }
  if (d.tree) { OS.tree = d.tree; OS.device.setTree(d.tree); flatten(); emit('tree'); }
  for (const [a, b] of d.remap) remap(a, b);
  for (const [pid, x] of d.host) {
    if (x.t === 'res') { const p = pending.get(x.id); if (p) { pending.delete(x.id); x.err ? p.no(new Error(x.err)) : p.ok(x.v); } }
    else if (x.t === 'ready') { const p = new Proc(pid), k = x.inst || 'shell'; if (x.inst) OS.procs.set(x.inst, p); const w = waiting.get(k); if (w) { waiting.delete(k); w(p); } }
    else if (x.t === 'msg') { if (x.m && x.m.t === 'exit') procGone(x.m); else emit('wm:' + x.m.t, x.m); }
  }
  for (const r of d.up) service(r); OS.device.flush();
}
function procGone(m) { for (const [k, p] of OS.procs) if (p.pid === m.pid) { p.dead = true; OS.procs.delete(k); for (const [id, q] of pending) if (q.pid === m.pid) { pending.delete(id); q.no(new Error('应用进程已结束')); } const w = OS.wins.find(w => w.proc === p); if (w && !w.closed) { w.killed = true; w.destroy(); } } emit('exit', m); }
function flatten() { const out = [{ id: 'outer', parentId: null, name: OS.settings.name, state: 'running', path: '', depth: 0 }]; const w = (l, p, par, d) => { for (const k of l) { const q = p + k.pid + '/'; out.push({ id: k.id, parentId: par, name: k.name, state: k.st, path: q, pid: k.pid, rate: k.rate, err: k.err, depth: d }); w(k.kids || [], q, k.id, d + 1); } }; w(OS.tree, '', 'outer', 1); OS.systems = out; }
OS.frozenBy = path => { const parts = path.split('/'); let p = ''; for (let i = 0; i < parts.length - 1; i++) { p += parts[i] + '/'; const s = OS.systems.find(s => s.path === p); if (s && s.state === 'paused') return s; } return null; };
// 事件
const subs = {}; export const on = (k, f) => { (subs[k] = subs[k] || []).push(f); return () => { subs[k] = subs[k].filter(x => x !== f); }; }; export const emit = (k, v) => { for (const f of subs[k] || []) f(v); };
// 子树消失或窗口关闭：释放属于它的订阅与投送
function gone(n) { const p = n.endsWith('*') ? n.slice(0, -1) : null; for (const [id, s] of OS.subs) if (p ? s.path.startsWith(p) : s.surf === n) OS.subs.delete(id); emit('gone', { name: p ? null : n, prefix: p }); }
function remap(a, b) { for (const [id, s] of OS.subs) if (s.path.startsWith(a)) OS.subs.delete(id); emit('remap', { from: a, to: b }); }
// 后代经各层内核转交上来的请求
const services = OS.services = {
  clip: r => { OS.addClip(r.a, r.from); return true; },
  drag: r => { startDrag(r.a.items, { from: r.from, path: r.path }); return true; },
  export: async r => { const f = await OS.exportDialog(r.a.name, r.a.data, r.from); return f || false; }, import: async r => OS.importDialog(r.from)
};
async function service(r) { const f = services[r.op], pre = r.path.slice(0, r.path.lastIndexOf('/') + 1); try { if (!f) throw new Error('根系统没有这项服务：' + r.op); const v = await f(r, pre); if (r.rid) post({ t: 'reply', path: r.path, rid: r.rid, v }); } catch (e) { if (r.rid) post({ t: 'reply', path: r.path, rid: r.rid, err: e.message }); else console.warn(e.message); } }

// ---------------------------------------------------------------- 窗口
const winsEl = $('<div id="wins"></div>', desk), snapEl = $('<div id="snap"></div>', desk); let winNo = 1;
export const px = n => n * OS.scale + 'px'; OS.area = () => ({ w: winsEl.clientWidth / OS.scale, h: winsEl.clientHeight / OS.scale });
export class Win {
  constructor(o) { // o: {app,title,w,h,icon,lvl,chip,proc,onclose,big}
    Object.assign(this, { app: o.app, title: o.title, st: 'normal', dirty: false, o, proc: o.proc || null, closed: false, kids: [] }); this.id = 'outer:w' + winNo++;
    const a = OS.area(), n = OS.wins.length % 7; this.mw = o.mw || 320; this.mh = o.mh || 200; this.w = Math.min(o.w || 760, a.w - 20); this.h = Math.min(o.h || 520, a.h - 16);
    this.x = o.x ?? Math.max(8, Math.min((a.w - this.w) / 2 + n * 26 - 60, a.w - this.w - 8)); this.y = o.y ?? Math.max(8, Math.min((a.h - this.h) / 2 - 40 + n * 24, a.h - this.h - 8));
    const el = this.el = $(`<section class="win" role="dialog" data-testid="app-window" data-app-id="${o.app}" data-system-id="outer" data-window-id="${this.id}"><header data-testid="window-titlebar">${o.chip ? `<span class="chip">${o.chip}</span>` : icon('app:' + (o.icon || o.app), 19)}<span class="tt"></span><div class="tctl"></div><div class="wctl"><button data-testid="window-minimize" aria-label="最小化">${icon('min', 15)}</button><button data-testid="window-maximize" aria-label="最大化">${icon('max', 14)}</button><button data-testid="window-close" aria-label="关闭">${icon('close', 15)}</button></div></header><div class="body"></div>${['n', 's', 'w', 'e', 'nw', 'ne', 'sw', 'se'].map(d => `<div class="rz ${d}" data-d="${d}" data-testid="${d === 'se' ? 'window-resize' : 'window-resize-' + d}"></div>`).join('')}</section>`, winsEl);
    el.style.setProperty('--lv', o.lvl != null ? lv(o.lvl) : 'var(--accent)'); this.body = el.querySelector('.body'); this.tctl = el.querySelector('.tctl'); this.head = el.querySelector('header'); el._win = this;
    const q = s => el.querySelector(`[data-testid="${s}"]`); q('window-minimize').onclick = () => this.minimize(); q('window-maximize').onclick = () => this.toggle(); q('window-close').onclick = () => this.close();
    el.addEventListener('pointerdown', () => this.activate(), true); this.head.addEventListener('pointerdown', e => { if (e.button === 0 && !e.target.closest('button,select')) this.dragMove(e); }); this.head.addEventListener('dblclick', e => { if (!e.target.closest('button,select')) this.toggle(); });
    this.head.addEventListener('contextmenu', e => { e.preventDefault(); menu([{ label: this.st === 'normal' ? '最大化' : '还原', icon: 'max', do: () => this.toggle() }, { label: '贴靠到左半屏', icon: 'left', do: () => this.snap('left') }, { label: '贴靠到右半屏', icon: 'right', do: () => this.snap('right') }, { label: '最小化', icon: 'min', do: () => this.minimize() }, null, { label: '关闭', icon: 'close', do: () => this.close() }], e.clientX, e.clientY); });
    for (const r of el.querySelectorAll('.rz')) r.addEventListener('pointerdown', e => { if (e.button === 0) this.dragSize(e, r.dataset.d); });
    this.setTitle(o.title); OS.wins.push(this); if (o.big) this.layout('max'); else this.apply(); this.activate(); emit('wins');
  }
  setTitle(t, dirty) { if (t != null) this.title = t; if (dirty != null) this.dirty = dirty; const s = (this.dirty ? '● ' : '') + this.title; this.el.querySelector('.tt').textContent = s; this.el.setAttribute('aria-label', this.title); emit('wins'); }
  apply() { const s = this.el.style; s.left = px(Math.round(this.x)); s.top = px(Math.round(this.y)); s.width = px(Math.round(this.w)); s.height = px(Math.round(this.h)); this.el.classList.toggle('max', this.st === 'max'); this.el.classList.toggle('left', this.st === 'left'); this.el.classList.toggle('right', this.st === 'right'); this.el.classList.toggle('min', this.st === 'min'); this.el.dataset.state = this.state(); const b = this.el.querySelector('[data-testid=window-maximize]'); const k = this.st === 'normal' ? 'max' : 'restore'; if (b._k !== k) { b._k = k; b.innerHTML = icon(k, 14); b.setAttribute('aria-label', k === 'max' ? '最大化' : '还原'); } }
  state() { return { max: 'maximized', min: 'minimized' }[this.st] || this.st; }
  layout(st) { const a = OS.area(); if (this.st === 'normal') this.r = [this.x, this.y, this.w, this.h]; this.st = st; if (st === 'max') [this.x, this.y, this.w, this.h] = [0, 0, a.w, a.h]; else if (st === 'left') [this.x, this.y, this.w, this.h] = [0, 0, a.w / 2, a.h]; else if (st === 'right') [this.x, this.y, this.w, this.h] = [a.w / 2, 0, a.w / 2, a.h]; else if (st === 'normal' && this.r) [this.x, this.y, this.w, this.h] = this.r; this.apply(); emit('wins'); }
  toggle() { this.layout(this.st === 'normal' ? 'max' : 'normal'); } snap(s) { this.layout(s); }
  minimize() { this.prev = this.st; this.st = 'min'; this.apply(); if (OS.active === this) { OS.active = null; this.el.classList.remove('on'); this.onfocus && this.onfocus(false); document.activeElement && document.activeElement.blur && document.activeElement.blur(); const t = OS.wins.filter(w => w.st !== 'min').sort((a, b) => b.z - a.z)[0]; if (t) t.activate(); } emit('wins'); }
  activate() { if (this.closed) return; if (this.st === 'min') { this.st = this.prev || 'normal'; this.apply(); } if (OS.active !== this) { const o = OS.active; if (o) { o.el.classList.remove('on'); o.onfocus && o.onfocus(false); } OS.active = this; this.z = ++OS.z; this.el.style.zIndex = this.z; this.el.classList.add('on'); this.onfocus && this.onfocus(true); emit('wins'); } }
  blur() { if (OS.active === this) { OS.active = null; this.el.classList.remove('on'); this.onfocus && this.onfocus(false); emit('wins'); } }
  dragMove(e) {
    e.preventDefault(); const s = OS.scale, sx = e.clientX, sy = e.clientY; let r = [this.x, this.y], moved = false, snap = null; desk.classList.add('dragging'); this.head.setPointerCapture(e.pointerId);
    const mv = ev => { const dx = (ev.clientX - sx) / s, dy = (ev.clientY - sy) / s; if (!moved && Math.abs(dx) + Math.abs(dy) < 4) return; if (!moved) { moved = true; if (this.st !== 'normal' && this.r) { const f = (sx / s - this.x) / this.w; this.st = 'normal'; this.w = this.r[2]; this.h = this.r[3]; r = [sx / s - this.w * f, this.y]; this.r = null; } }
      const a = OS.area(); this.x = Math.max(80 - this.w, Math.min(a.w - 80, r[0] + dx)); this.y = Math.max(0, Math.min(a.h - 34, r[1] + dy)); this.apply(); snap = ev.clientX <= 6 ? 'left' : ev.clientX >= innerWidth - 7 ? 'right' : ev.clientY <= 3 ? 'max' : null; snapEl.style.display = snap ? 'block' : 'none'; if (snap) { snapEl.style.cssText = `display:block;top:6px;height:calc(100% - ${px(48)} - 12px);left:${snap === 'right' ? 'calc(50% + 4px)' : '6px'};width:${snap === 'max' ? 'calc(100% - 12px)' : 'calc(50% - 10px)'}`; } };
    const up = () => { this.head.removeEventListener('pointermove', mv); this.head.removeEventListener('pointerup', up); this.head.removeEventListener('lostpointercapture', up); desk.classList.remove('dragging'); snapEl.style.display = 'none'; if (snap) { this.x = r[0]; this.y = Math.max(6, r[1]); this.snap(snap); snap = null; } };
    this.head.addEventListener('pointermove', mv); this.head.addEventListener('pointerup', up); this.head.addEventListener('lostpointercapture', up);
  }
  dragSize(e, d) {
    e.preventDefault(); e.stopPropagation(); this.activate(); const s = OS.scale, t = e.target, sx = e.clientX, sy = e.clientY, r = [this.x, this.y, this.w, this.h]; t.setPointerCapture(e.pointerId); desk.classList.add('dragging');
    const mv = ev => { const dx = (ev.clientX - sx) / s, dy = (ev.clientY - sy) / s; let [x, y, w, h] = r; if (d.includes('e')) w = Math.max(this.mw, r[2] + dx); if (d.includes('s')) h = Math.max(this.mh, r[3] + dy); if (d.includes('w')) { w = Math.max(this.mw, r[2] - dx); x = r[0] + r[2] - w; } if (d.includes('n')) { h = Math.max(this.mh, r[3] - dy); y = Math.max(0, r[1] + r[3] - h); } Object.assign(this, { x, y, w, h }); this.apply(); };
    const up = () => { t.removeEventListener('pointermove', mv); t.removeEventListener('lostpointercapture', up); desk.classList.remove('dragging'); }; t.addEventListener('pointermove', mv); t.addEventListener('lostpointercapture', up);
  }
  async close() { if (this.closed) return; if (this.onclose && (await this.onclose()) === false) return; this.destroy(); }
  destroy() { if (this.closed) return; this.closed = true; this.ondestroy && this.ondestroy(); if (this.proc && !this.killed) OS.sys('kill', this.proc.pid).catch(() => { }); this.el.remove(); OS.wins = OS.wins.filter(w => w !== this); if (OS.active === this) { OS.active = null; const t = OS.wins.filter(w => w.st !== 'min').sort((a, b) => b.z - a.z)[0]; if (t) t.activate(); } emit('wins'); }
}
OS.relayout = () => { const a = OS.area(); for (const w of OS.wins) { if (w.st === 'max' || w.st === 'left' || w.st === 'right') { const r = w.r; const s = w.st; w.layout(s); w.r = r; } else if (w.st === 'normal') { w.w = Math.min(w.w, a.w); w.h = Math.min(w.h, a.h); w.x = Math.max(80 - w.w, Math.min(w.x, a.w - 80)); w.y = Math.max(0, Math.min(w.y, a.h - 40)); w.apply(); } } };
desk.addEventListener('pointerdown', e => { if (!e.target.closest('.win,.pop,.menu,#bar,.modal') && OS.active) { document.activeElement && document.activeElement.blur && document.activeElement.blur(); OS.active.blur(); } });

// ---------------------------------------------------------------- 菜单、对话框、通知
let menuEl = null; export function closeMenu() { if (menuEl) { menuEl.remove(); menuEl = null; } }
export function menu(items, x, y) {
  closeMenu(); menuEl = $('<div class="menu" role="menu" data-testid="context-menu" data-system-id="outer"></div>', desk);
  for (const it of items) { if (!it) { menuEl.append(document.createElement('hr')); continue; } const b = $(`<button role="menuitem" class="${it.bad ? 'bad' : ''}" data-testid="${it.tid || 'menu-item'}" ${it.dis ? 'disabled' : ''}>${icon(it.icon || 'doc', 16)}<span></span></button>`, menuEl); b.querySelector('span').textContent = it.label; if (it.attrs) for (const k in it.attrs) b.setAttribute(k, it.attrs[k]); b.onclick = () => { closeMenu(); it.do(); }; }
  const r = menuEl.getBoundingClientRect(); menuEl.style.left = Math.max(4, Math.min(x, innerWidth - r.width - 4)) + 'px'; menuEl.style.top = Math.max(4, Math.min(y, innerHeight - r.height - 4)) + 'px'; return menuEl;
}
document.addEventListener('pointerdown', e => { if (menuEl && !menuEl.contains(e.target)) closeMenu(); }, true); document.addEventListener('keydown', e => { if (e.key === 'Escape') { if (menuEl) { closeMenu(); e.stopPropagation(); } emit('escape'); } }, true); window.addEventListener('blur', () => setTimeout(() => { if (document.activeElement && document.activeElement.tagName === 'WEBVIEW') closeMenu(); }, 0));
export function dialog({ title, text, fields = [], buttons = [['ok', '确定', 'main']], bad, html }) {
  return new Promise(ok => {
    const m = $(`<div class="modal" role="dialog" aria-modal="true" data-testid="dialog" data-system-id="outer"><form class="dlg ${bad ? 'bad' : ''}"><h3></h3><p></p><div class="fx"></div><footer></footer></form></div>`, desk); m.querySelector('h3').textContent = title; const p = m.querySelector('p'); if (text) p.textContent = text; else p.remove(); if (html) m.querySelector('.fx').innerHTML = html;
    const ins = fields.map(f => { const l = $(`<label><span></span><input data-testid="dialog-${f.id}" spellcheck="false"></label>`, m.querySelector('.fx')); l.firstChild.textContent = f.label; const i = l.querySelector('input'); i.value = f.v ?? ''; if (f.type) i.type = f.type; return i; });
    const fin = b => { m.remove(); const v = {}; fields.forEach((f, i) => { v[f.id] = ins[i].value; }); ok({ btn: b, v }); };
    buttons.forEach(([id, label, kind], i) => { const b = $(`<button type="${i ? 'button' : 'submit'}" class="btn ${kind || ''}" data-testid="dialog-${id}"></button>`, m.querySelector('footer')); b.textContent = label; if (i) b.onclick = () => fin(id); });
    m.querySelector('form').onsubmit = e => { e.preventDefault(); fin(buttons[0][0]); }; m.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape') fin(buttons.some(b => b[0] === 'cancel') ? 'cancel' : buttons[0][0]); });
    if (ins[0]) { ins[0].focus(); const d = fields[0].stem ? ins[0].value.lastIndexOf('.') : -1; ins[0].setSelectionRange(0, d > 0 ? d : ins[0].value.length); } else m.querySelector('button').focus();
  });
}
const toastEl = $('<div id="toasts" aria-live="polite"></div>', desk); const hm = t => new Date(t).toTimeString().slice(0, 5);
export function noteHTML(n) { return `<div class="note" role="listitem" data-testid="notification"><b>${esc(n.title)}</b><p>${esc(n.text)}</p><time>${hm(n.at)}</time></div>`; }
export function notify(title, text) { const n = { title, text: text || '', at: Date.now() }; OS.notes.unshift(n); OS.notes.length = Math.min(OS.notes.length, 80); OS.unseen = (OS.unseen || 0) + 1; emit('notes'); if (!OS.settings.dnd) { const e = $(noteHTML(n), toastEl); e.dataset.testid = 'toast'; setTimeout(() => e.remove(), 4500); while (toastEl.children.length > 4) toastEl.firstChild.remove(); } }
OS.addClip = (text, from) => { text = String(text); if (!text) return; OS.clip = text; navigator.clipboard && navigator.clipboard.writeText(text).catch(() => { }); OS.clips = [{ text, from: from || 'outer', at: Date.now() }, ...OS.clips.filter(c => c.text !== text)].slice(0, 30); emit('clips'); };
document.addEventListener('copy', () => { const a = document.activeElement; let t = ''; if (a && (a.tagName === 'TEXTAREA' || a.tagName === 'INPUT') && a.selectionStart != null) t = a.value.slice(a.selectionStart, a.selectionEnd); else t = String(getSelection()); if (t) { OS.clips = [{ text: t, from: 'outer', at: Date.now() }, ...OS.clips.filter(c => c.text !== t)].slice(0, 30); OS.clip = t; emit('clips'); } });
OS.exportDialog = async (name, data, from) => { const d = await window.host.exportInfo(); const r = await dialog({ title: '保存到本机', text: `把${from && from !== 'outer' ? ' ' + from + ' 的' : ''}“${name}”保存为本机文件。`, fields: [{ id: 'path', label: '本机路径', v: d + '\\' + name.replace(/[<>:"/\\|?*]/g, '_') }], buttons: [['ok', '保存', 'main'], ['pick', '选择位置…'], ['cancel', '取消']] }); let p = r.v.path; if (r.btn === 'cancel') return null; if (r.btn === 'pick') { p = await window.host.pick({ save: true, name }); if (!p) return null; } const q = await window.host.exportFile(p, data); if (q.err) throw new Error('保存失败：' + q.err); notify('已保存到本机', q.path); return q.path; };
OS.importDialog = async from => { const d = await window.host.exportInfo(); const r = await dialog({ title: '从本机导入', text: `导入到 ${from && from !== 'outer' ? from : OS.settings.name}。`, fields: [{ id: 'path', label: '本机文件路径', v: OS.lastImport || d + '\\' }], buttons: [['ok', '导入', 'main'], ['pick', '选择文件…'], ['cancel', '取消']] }); let p = r.v.path; if (r.btn === 'cancel') return null; if (r.btn === 'pick') { p = await window.host.pick({}); if (!p) return null; } const q = await window.host.importFile(p); if (q.err) throw new Error('导入失败：' + q.err); OS.lastImport = p; return { name: q.name, data: q.data }; };

// ---------------------------------------------------------------- 文件拖放（跨所有层级）
const ghost = $('<div id="ghost" data-testid="drag-ghost"></div>', desk); let drag = null;
export function startDrag(items, o) { // items: [{name, data}] 或 [{name, path, dir}]（根系统文件，投放时读取）
  if (drag) return; if (!OS.pointer || !OS.pointer.down) return; drag = { items, o, over: null }; const v = [...OS.device.views].find(v => v.down); if (v) { v.down = false; v.o.input({ k: 'up', b: 0, ...(v.last || { x: 0, y: 0 }) }); } desk.classList.add('dragging'); moveDrag(OS.pointer);
}
OS.dragging = () => !!drag;
function targetAt(x, y) {
  const els = document.elementsFromPoint(x, y); let sys = null, label = null; for (const e of els) { const h = e.closest('.dv'); if (h && h._view) { const n = e.closest('[data-system-id]'); if (n && h.contains(n) && h !== n) { sys = n.dataset.systemId; const w = e.closest('[data-app-id]'); label = w && h.contains(w) && w.dataset.appId !== 'system' ? w.getAttribute('aria-label') : '桌面'; } return { view: h._view, sys: sys || h._view.o.label(), label: label || '' }; } const d = e.closest('[data-drop]'); if (d) return { el: d, path: d.dataset.drop, label: OS.settings.name + ':' + d.dataset.drop }; if (e.closest('.win,#bar,.pop')) return null; } return { el: null, path: '/Documents', label: OS.settings.name + ':/Documents' };
}
function moveDrag(p) {
  const t = targetAt(p.x, p.y), d = drag; if (d.over && d.over.view && (!t || t.view !== d.over.view)) d.over.view.o.input({ k: 'drag', phase: 'leave', x: 0, y: 0, names: [] }); if (d.over && d.over.el) d.over.el.classList.remove('drop'); d.over = t;
  if (t && t.view) { const v = t.view, r = v.host.getBoundingClientRect(); d.pos = { x: (p.x - r.left) / v.s, y: (p.y - r.top) / v.s }; if (!d.at || performance.now() - d.at > 25) { d.at = performance.now(); v.o.input({ k: 'drag', phase: 'over', ...d.pos, names: d.items.map(i => i.name) }); } } if (t && t.el) t.el.classList.add('drop');
  ghost.innerHTML = `<b>${esc(d.items.length > 1 ? d.items.length + ' 个文件' : d.items[0].name)}</b><em>${t ? '→ ' + esc(t.view ? t.sys + (t.label ? ' · ' + t.label : '') : t.label) : '这里不能放置'}</em>`; ghost.style.cssText = `display:block;left:${Math.min(p.x + 14, innerWidth - 260)}px;top:${Math.min(p.y + 14, innerHeight - 60)}px`;
}
async function endDrag(p, cancel) {
  const d = drag; if (!cancel) moveDrag(p); drag = null; ghost.style.display = 'none'; desk.classList.remove('dragging'); const t = d.over; if (t && t.el) t.el.classList.remove('drop'); if (cancel || !t) { if (t && t.view) t.view.o.input({ k: 'drag', phase: 'leave', x: 0, y: 0, names: [] }); return; }
  try {
    if (!t.view && d.items.every(i => i.path) && d.items.every(i => dir(i.path) === t.path || i.path === t.path)) return; let items = []; for (const i of d.items) { if (i.data != null) items.push({ name: i.name, data: i.data }); else if (i.dir) throw new Error('跨系统传递只支持文件：' + i.name); else items.push({ name: i.name, data: await OS.sys('read', i.path) }); }
    if (t.view) t.view.o.input({ k: 'drag', phase: 'drop', ...d.pos, names: items.map(i => i.name), items }); else await OS.receive(t.path, items, d.o.from);
  } catch (e) { notify('传递失败', e.message); }
}
OS.receive = async (to, items, from) => { const have = []; for (const i of items) if (await OS.sys('stat', join(to, i.name))) have.push(i.name); if (have.length) { const r = await dialog({ title: '覆盖同名文件？', text: `${OS.settings.name}:${to} 中已有 ${have.join('、')}。`, buttons: [['ok', '覆盖', 'main'], ['cancel', '取消']] }); if (r.btn !== 'ok') return; } for (const i of items) await OS.sys('write', join(to, i.name), i.data); notify('已接收文件', `${items.length} 个文件${from && from !== 'outer' ? '来自 ' + from + '，' : ''}放入 ${to}`); };
const ptr = e => { OS.pointer = { x: e.clientX, y: e.clientY, down: e.type === 'pointerup' || e.type === 'pointercancel' ? false : e.buttons > 0 }; };
for (const k of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) window.addEventListener(k, e => { ptr(e); if (!drag) return; if (k === 'pointermove') { if (e.buttons === 0) endDrag(OS.pointer); else moveDrag(OS.pointer); e.stopPropagation(); } if (k === 'pointerup') { e.stopPropagation(); endDrag(OS.pointer); } if (k === 'pointercancel') endDrag(OS.pointer, true); }, true);
document.addEventListener('keydown', e => { if (drag && e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); endDrag(OS.pointer, true); } }, true);
export function makeView(host, path, o) { host.classList.add('dv'); const v = new DisplayView(OS.device, host, path, { scale: () => OS.scale, dragging: () => !!drag, label: () => o.name || 'outer', ...o }); host._view = v; return v; }
