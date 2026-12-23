// 指针与键盘：部署拖放、朝向设定、改道确认、选择与视角。演示用合成事件走同一条路径。
import { $, el, setH, badge, costHtml, img } from './dom.js';
import { icon } from './icons.js';
import { TOWERS, TOWER_ORDER, ITEMS, ITEM_ORDER, TERR, towerStats } from './data.js';
import { towerKey } from './models/towers.js';

export class Input {
  constructor(app) {
    this.app = app; this.m = null; this.x = 0; this.y = 0; this.cam = null; this.flash = null; this.t = 0; const W = window;
    W.addEventListener('pointerdown', e => { app.audio.unlock(); if (this.ok(e)) this.down(e); }); W.addEventListener('pointermove', e => { if (this.ok(e)) this.move(e); }); W.addEventListener('pointerup', e => { this.pressing = false; if (this.ok(e)) this.up(e); }); W.addEventListener('pointercancel', () => { this.pressing = false; this.cam = null; if (this.m?.phase === 'drag') this.cancel(); });
    W.addEventListener('mousedown', e => { if (e.button === 1) e.preventDefault(); }); W.addEventListener('auxclick', e => e.preventDefault()); W.addEventListener('contextmenu', e => e.preventDefault()); W.addEventListener('dragstart', e => e.preventDefault());
    W.addEventListener('wheel', e => { if (!this.ok(e) || !this.play()) return; if (e.target.closest?.('.sel .bd, .modal, .tl')) return; e.preventDefault(); app.cam.zoom(e.deltaY * (e.deltaMode === 1 ? 30 : 1)); }, { passive: false }); W.addEventListener('keydown', e => { app.audio.unlock(); this.key(e); }); W.addEventListener('blur', () => { this.cam = null; });
  }
  ok(e) { return !(this.app.demo && e.isTrusted); }
  play() { return (this.app.mode === 'battle' && !this.app.ui.modal) || this.app.mode === 'demo'; }
  get sim() { return this.app.sim; } get view() { return this.app.view; }

  // ---------- 指针 ----------
  down(e) {
    this.x = e.clientX; this.y = e.clientY; this.pressing = true; if (!this.play()) return; const card = e.target.closest?.('[data-card]'), onCanvas = e.target === this.app.canvas;
    if (e.button === 1) { e.preventDefault(); this.cam = { pan: e.shiftKey, x: e.clientX, y: e.clientY }; return; }
    if (e.button === 2) { if (this.m) this.cancel(); else this.view.sel = null; return; } if (e.button !== 0) return;
    if (card) { const [k, id] = card.dataset.card.split(':'); if (this.m?.id === id && this.m.phase === 'pick') { this.cancel(); return; } this.begin(k, id, 'drag'); this.m.sx = e.clientX; this.m.sy = e.clientY; return; }
    if (onCanvas && this.m) { if (this.m.phase === 'pick') this.drop(); else if (this.m.phase === 'aim') this.commit(); }
    else if (onCanvas) this.downAt = [e.clientX, e.clientY];
  }
  move(e) {
    this.x = e.clientX; this.y = e.clientY; this.over = e.target; if (this.cam) { const c = this.cam, dx = e.clientX - c.x, dy = e.clientY - c.y; c.x = e.clientX; c.y = e.clientY; if (c.pan || e.shiftKey) this.app.cam.pan(dx, dy); else this.app.cam.orbit(dx, dy); return; }
    if (!this.play()) return; const m = this.m; if (m) { if (m.phase === 'drag' && Math.hypot(this.x - m.sx, this.y - m.sy) > 7) m.moved = true; this.track(); } else this.view.hover = e.target === this.app.canvas ? this.view.pickCell(this.x, this.y) : null;
  }
  up(e) {
    if (e.button === 1) { this.cam = null; return; } if (!this.play()) return; const m = this.m; this.x = e.clientX; this.y = e.clientY;
    if (m?.phase === 'drag' && e.button === 0) { if (!m.moved) { m.phase = 'pick'; return; } this.over = document.elementFromPoint(this.x, this.y); this.drop(true); return; }
    if (!m && this.downAt && e.target === this.app.canvas && e.button === 0) { if (Math.hypot(e.clientX - this.downAt[0], e.clientY - this.downAt[1]) < 8) this.select(e.clientX, e.clientY); } this.downAt = null;
  }
  select(x, y) { const p = this.view.pick(x, y), o = this.view.sel; if (!p || (o && p.cell != null && !p.tower && o.cell === p.cell && !o.tower) || (p.cell != null && !p.tower && this.sim.g.cells[p.cell].t === '.')) this.view.sel = null; else { this.view.sel = p; this.app.audio.play('pick'); } }

  // ---------- 部署与道具 ----------
  begin(kind, id, phase = 'pick') {
    this.cancel(true); const s = this.sim, T = kind === 'tower'; const hint = s.g.cells.filter(c => T ? TERR[id].includes(c.t) && !s.towerAt.has(c.i) && !(c.t === 'N' && (s.nodeAt.get(c.i).by || s.nodeAt.get(c.i).cool > 0)) : id === 'isolator' ? c.t === 'N' && !s.nodeAt.get(c.i).by && !(s.nodeAt.get(c.i).cool > 0) : id === 'backup' ? s.towerAt.has(c.i) && (s.towerAt.get(c.i).hp < s.towerAt.get(c.i).maxHp - 1 || s.towerAt.get(c.i).enc > 0) : false).map(c => c.i);
    this.m = { kind, id, phase, cell: -1, dir: 0, hint, sx: this.x, sy: this.y, st: T ? towerStats(id, 1) : null, v: -1 }; this.view.sel = null; this.view.hover = null; this.flash = null; this.app.audio.play('pick'); this.app.ui.tipOff(); this.track();
  }
  onHud() { const o = this.over; return !!(o && o !== this.app.canvas && o.closest?.('.pane, .btn, .card')); }
  // 吸附到最近的合法地形
  snap() {
    const m = this.m, s = this.sim, cam = this.app.cam, want = m.kind === 'tower' ? TERR[m.id] : m.id === 'isolator' ? 'N' : m.id === 'downgrade' ? '#NEO' : 'T'; if (this.onHud()) return -1; let best = -1, bd = 0.78;
    for (const c of s.g.cells) { if (want === 'T' ? !s.towerAt.has(c.i) : !want.includes(c.t)) continue; const p = cam.ground(this.x, this.y, c.t === 'P' ? 0.42 : 0.05); if (!p) continue; const d = Math.hypot(p.x - c.x, p.z - c.y); if (d < bd) { bd = d; best = c.i; } } return best >= 0 ? best : (this.view.pickCell(this.x, this.y) ?? -1);
  }
  track() {
    const m = this.m; if (!m) return; if (m.phase === 'aim') { const c = this.sim.g.cells[m.cell], p = this.app.cam.ground(this.x, this.y, 0.42); if (p && Math.hypot(p.x - c.x, p.z - c.y) > 0.35) m.dir = Math.atan2(p.x - c.x, p.z - c.y); } else if (m.phase !== 'confirm') { const c = this.snap(); if (c !== m.cell) { m.cell = c; m.v = -1; if (m.kind === 'tower' && c >= 0 && m.id === 'interceptor') m.dir = this.autoDir(c); } } this.check();
  }
  autoDir(cell) { const s = this.sim, c = s.g.cells[cell]; let n = 0, x = 0, z = 0; for (const k in s.routes) for (const i of s.routes[k].path || []) { const q = s.g.cells[i], d = Math.hypot(q.x - c.x, q.y - c.y); if (d < 3.2 && d > 0) { x += (q.x - c.x) / d; z += (q.y - c.y) / d; n++; } } return n && (Math.abs(x) + Math.abs(z)) > 0.05 ? Math.atan2(x, z) : 0; }
  check() { const m = this.m, s = this.sim; if (!m || m.cell < 0) { if (m) m.chk = null; return; } m.chk = m.kind === 'remove' ? { ...s.canRemove(m.id), ...(s.tower(m.id) ? {} : { gone: true }) } : m.kind === 'tower' ? s.canPlace(m.id, m.cell) : s.canItem(m.id, m.cell); m.v = s.version; m.ct = this.t; }
  drop(fromDrag) {
    const m = this.m; this.track(); if (m.cell < 0) { this.cancel(); return; } if (!m.chk?.ok) { const c = this.sim.g.cells[m.cell]; if (c.t === '.' && fromDrag) { this.cancel(); return; } this.deny(m.chk.why, m.chk, m.cell); if (fromDrag) this.cancel(true); return; }
    const c = this.sim.g.cells[m.cell]; if (m.kind === 'tower' && m.id === 'interceptor') { m.phase = 'aim'; this.app.audio.play('click'); } else if ((m.kind === 'tower' && c.t === 'N') || (m.kind === 'item' && m.id !== 'backup')) { m.phase = 'confirm'; this.app.audio.play('open_'); this.popup(); } else this.commit();
  }
  commit() {
    const m = this.m; if (!m) return; this.check(); const s = this.sim; if (!m.chk?.ok) { this.deny(m.chk?.why || '目标已不存在', m.chk || {}, m.cell); this.cancel(true); return; }
    if (m.kind === 'tower') s.place(m.id, m.cell, m.dir); else if (m.kind === 'item') s.useItem(m.id, m.cell); else if (m.kind === 'remove') s.remove(m.id); this.clear(); this.app.flush();
  }
  deny(why, chk, cell) { this.app.audio.play('deny'); this.flash = { until: this.t + 2.6, why, sealed: chk?.preview?.sealed || null, cell, x: this.x, y: this.y }; this.app.ui.hud.toast(why, 'block', '#ff5262'); }
  askRemove(id) { const t = this.sim.tower(id); if (!t) return; if (!t.node) { this.sim.remove(id); this.view.sel = null; this.app.flush(); return; } this.clear(); this.m = { kind: 'remove', id, phase: 'confirm', cell: t.cell, dir: 0, hint: [] }; this.check(); this.popup(); this.app.audio.play('open_'); }
  cancel(quiet) { if (this.m && !quiet) this.app.audio.play('back'); this.clear(); }
  clear() { this.m = null; if (this.app.view) this.app.view.overlay = null; this.pop?.remove(); this.pop = null; this.hintEl?.remove(); this.hintEl = null; this.chip?.remove(); this.chip = null; }

  // ---------- 改道确认 ----------
  popup() { this.pop?.remove(); const m = this.m, title = m.kind === 'remove' ? '撤下并恢复直通' : m.kind === 'item' ? ITEMS[m.id].name : `${TOWERS[m.id].name} · 隔离节点`; this.pop = el(`<div class="pop pane"><div class="plate"><span>${title}</span><small>路由预览</small></div><div class="bd"><div class="rts"></div><div class="fee"></div><div class="bs"><button class="btn" data-act="popNo">取消<span class="key">Esc</span></button><button class="btn pri" data-act="popYes">${icon('check')}确认</button></div></div></div>`); this.app.ui.root.append(this.pop); this.popFill(); this.placePop(); }
  popFill() {
    const m = this.m, s = this.sim, p = m.chk?.preview, h = s.g.entries.map(e => { const a = s.routes[e.key], b = p?.routes[e.key], n = r => r?.path ? r.path.length - 1 : '—'; return b?.changed ? `<div class="rt">${badge(e.key)}<span>${b.exit !== a.exit ? `改去 <u>${s.map.exits[b.exit]?.short || '无路'}</u>` : '改道'}</span><span class="d">${n(a)} → <u>${n(b)}</u> 跳</span></div>` : `<div class="rt same">${badge(e.key)}<span>路线不变</span><span class="d">${n(a)} 跳</span></div>`; }).join('');
    setH($('.rts', this.pop), h); const cost = m.kind === 'remove' ? null : m.kind === 'tower' ? s.placeCost(m.id, m.cell) : ITEMS[m.id].cost; setH($('.fee', this.pop), !m.chk?.ok ? `<b class="poor">${m.chk?.why || '目标已不存在'}</b>` : cost ? `消耗 <b>${costHtml(cost)}</b>` : `返还 <b class="res-c">${s.tower(m.id) ? s.refundOf(s.tower(m.id)) : 0} 算力</b> 14 秒内不能再次隔离`); this.pop.classList.toggle('bad', !m.chk?.ok); $('[data-act=popYes]', this.pop).classList.toggle('off', !m.chk?.ok);
  }
  // 弹窗避开节点、新旧路线与面板：在四周候选位置里选遮挡最少的
  placePop() {
    const m = this.m, a = this.app, g = this.sim.g, c = g.cells[m.cell], r = a.rem, w = 21.5 * r, h = this.pop.offsetHeight || 15 * r, key = `${m.v}.${a.w}.${a.h}.${h}`; const p = a.cam.project(c.x, 0.3, c.y), px = p.x, py = p.y; let q = this.popAt;
    if (!q || q.key !== key || q.m !== m) {
      const pts = [], add = (path, k) => { for (const i of path || []) { const o = a.cam.project(g.cells[i].x, 0.1, g.cells[i].y); pts.push([o.x - px, o.y - py, k]); } }; for (const k in this.sim.routes) { const n = m.chk?.preview?.routes[k]; if (n?.changed) add(n.path, 3); add(this.sim.routes[k].path, 1); }
      let best = null, bs = 1e9; for (let i = 0; i < 24; i++) for (const d of [1, 1.6, 2.4]) { const an = i / 24 * Math.PI * 2, ox = Math.cos(an) * (w * 0.5 + 3 * r) * d - w / 2, oy = Math.sin(an) * (h * 0.5 + 3 * r) * d - h / 2, x = px + ox, y = py + oy; if (x < 0.9 * r || y < 5.6 * r || x + w > a.w - 0.9 * r || y + h > a.h - 11.6 * r) continue; let s = d * 1.4 + (x < 20.2 * r || x + w > a.w - 20.6 * r ? 2.5 : 0); if (ox < 1.6 * r && ox + w > -1.6 * r && oy < 1.6 * r && oy + h > -1.6 * r) s += 60; for (const [qx, qy, k] of pts) if (qx > ox - r && qx < ox + w + r && qy > oy - r && qy < oy + h + r) s += k; if (s < bs) { bs = s; best = [ox, oy]; } }
      q = this.popAt = { key, m, ox: best?.[0] ?? 3.4 * r, oy: best?.[1] ?? -h / 2 };
    } this.pop.style.left = Math.max(0.9 * r, Math.min(a.w - w - 0.9 * r, px + q.ox)) + 'px'; this.pop.style.top = Math.max(5.4 * r, Math.min(a.h - h - r, py + q.oy)) + 'px';
  }

  // ---------- 每帧：把当前操作写成场内标记 ----------
  tick(dt) {
    this.t += dt; const v = this.view, m = this.m; if (!this.play()) { if (m) this.clear(); v.hover = null; return; }
    if (!m) { if (this.flash && this.t < this.flash.until) { v.overlay = { cell: this.flash.cell, ok: false, sealed: this.flash.sealed }; } else { this.flash = null; v.overlay = null; } this.hintAt(this.flash && this.t < this.flash.until - 1 ? this.flash.why : null, true, this.flash); return; }
    if (m.kind === 'remove' && !this.sim.tower(m.id)) { this.clear(); return; } if (m.v !== this.sim.version || this.t - (m.ct || 0) > 0.2) this.check(); if (m.phase === 'drag' || m.phase === 'pick') this.track();
    const c = m.cell >= 0 ? this.sim.g.cells[m.cell] : null, valid = !!m.chk?.ok, T = m.kind === 'tower', g = c || !T ? null : this.onHud() ? null : this.app.cam.ground(this.x, this.y, 0.35);
    v.overlay = { type: T ? m.id : null, st: m.st, cell: m.cell, dir: m.dir, ok: valid, ghost: T ? towerKey(m.id, 1, null, m.id === 'gate' || c?.t === 'N') : null, free: g, preview: m.chk?.preview, sealed: m.chk?.preview?.sealed, cells: m.chk?.cells, hint: m.phase === 'drag' || m.phase === 'pick' ? m.hint : null, item: m.kind === 'item' ? m.id : null };
    if (this.pop) { this.popFill(); this.placePop(); }
    const text = m.phase === 'aim' ? '移动鼠标设定朝向，单击确认，右键取消' : m.phase === 'confirm' ? null : c && !valid ? (this.sim.g.cells[m.cell].t === '.' ? null : m.chk?.why) : c ? (m.id === 'interceptor' ? '松开后设定朝向' : m.chk?.preview ? '松开后确认新路线' : null) : null; this.hintAt(text, c && !valid);
    const chip = !c && !g && m.phase !== 'confirm'; if (chip && !this.chip) { this.chip = el(`<div class="chip">${T ? img(m.id) : icon(m.id)}</div>`); if (T) this.chip.firstChild.style.width = '100%'; this.app.ui.root.append(this.chip); } if (!chip && this.chip) { this.chip.remove(); this.chip = null; } if (this.chip) { this.chip.style.left = this.x + 'px'; this.chip.style.top = this.y + 'px'; }
  }
  hintAt(text, bad, at) { if (!text) { this.hintEl?.remove(); this.hintEl = null; return; } if (!this.hintEl) { this.hintEl = el('<div class="chint"></div>'); this.app.ui.root.append(this.hintEl); } const h = this.hintEl; if (h._t !== text) { h._t = text; h.textContent = text; } h.classList.toggle('bad', !!bad); const w = h.offsetWidth, x = Math.min(at?.x ?? this.x, this.app.w - w - 40); h.style.left = x + 'px'; h.style.top = (at?.y ?? this.y) + 'px'; }

  // ---------- 键盘 ----------
  key(e) {
    const a = this.app, k = e.key; if (e.repeat && !['+', '-'].includes(k)) return; if (a.demo) { if (k === 'Escape') a.demo.exit(); return; } if (a.virtual) return; if (e.ctrlKey || e.metaKey) return; const L = k.length === 1 ? k.toLowerCase() : k;
    if (L === 'm') { a.ui.act.mute(); return; } if (a.mode !== 'battle') { if (k === 'Escape') a.ui.back(); return; }
    if (a.ui.modal) { if (k === 'Escape') a.ui.back(); return; }
    if (k === 'Escape') { if (this.m) this.cancel(); else if (this.view.sel) this.view.sel = null; else a.ui.act.menu(); return; } if (k === 'Enter' && this.m && (this.m.phase === 'aim' || this.m.phase === 'confirm')) { e.preventDefault(); this.commit(); return; }
    if (k === ' ') { e.preventDefault(); if (document.activeElement?.blur) document.activeElement.blur(); a.ui.act.pause(); return; } if (k === 'Home' || k === '.') { a.cam.home(false); return; }
    const ti = TOWER_ORDER.find(t => TOWERS[t].key === k), it = ITEM_ORDER.find(t => ITEMS[t].key.toLowerCase() === L); if (ti || it) { const id = ti || it; if (this.m?.id === id) this.cancel(); else { this.over = document.elementFromPoint(this.x, this.y); this.begin(ti ? 'tower' : 'item', id, 'pick'); } return; }
    if (L === 'r' && this.m?.kind === 'tower') { this.m.dir += Math.PI / 4; return; } if (L === 'n') { a.ui.act.call(); return; } if (L === 'v') { a.ui.act.bars(); return; } if (L === 's') { a.setSpeed(a.speed % 3 + 1); return; } const t = this.view.sel?.tower; if (!t) return; if (L === 'f') { this.sim.skill(t.id) || a.ui.hud.toast(this.sim.canSkill(t), 'block', '#ff5262'); a.flush(); } if (L === 'u' && t.level < 2 && !TOWERS[t.type].branches) a.ui.act.upgrade(`${t.id}:`); if (L === 'x' || k === 'Delete') this.askRemove(t.id);
  }
}
