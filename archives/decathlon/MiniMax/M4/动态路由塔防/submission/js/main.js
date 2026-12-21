// 《网络安全攻防战》主程序：界面流转、输入、部署交互、主循环与视频导出接口。
import { Game } from './game.js';
import { MAPS, TOWERS, ITEMS, TOWER_ORDER, ITEM_ORDER, CELL, towerStats } from './data.js';
import { Battlefield } from './scene.js';
import { UI } from './ui.js';
import { AudioSys } from './audio.js';
import { renderIcons } from './icons.js';
import { DemoPlayer } from './demo.js';

const $ = (id) => document.getElementById(id);
const DEFAULT_HINT = '把底部卡片拖到地图上部署 · 点击塔 / 敌人 / 地块查看详情 · 中键拖动环绕 · Shift+中键平移 · 滚轮缩放';

// 改道提示：出口变了写“A → Y”，只是绕行写“A 绕行（仍到 X）”
const routeText = (g, pv, k) => {
  const to = pv.routes[k].exit, from = g.routes[k] ? g.routes[k].exit : null;
  return to !== from ? `${k} → ${to}` : `${k} 绕行（仍到 ${to}）`;
};

class App {
  constructor() {
    this.canvas = $('stage');
    this.audio = new AudioSys();
    this.scene = new Battlefield(this.canvas, $('floaters'));
    this.ui = new UI(this);
    this.demo = new DemoPlayer(this);
    this.mode = 'menu';
    this.game = null;
    this.paused = false;
    this.speed = 1;
    this.act = null;
    this.orbit = null;
    this.mx = null; this.my = null;
    this.known = new Set();
    this.quality = 'high';
    this.exportMode = false;
    this.fps = 30;
    this.frameIdx = 0;
    this.resultAt = 0;
    this.last = performance.now();
    this.clock = 0;
    try { const q = localStorage.getItem('nsdef-quality'); if (q) this.quality = q; } catch (e) { /* ignore */ }
  }

  boot() {
    this.ui.setIcons(renderIcons());
    this.ui.buildDeployBar();
    this.ui.buildLevelCards();
    this.ui.buildDemoCards();
    this.ui.buildCodex();
    this.ui.buildHelp();
    this.ui.buildSettings();
    this.setQuality(this.quality);
    this.scene.resize(window.innerWidth, window.innerHeight);
    this._bind();
    // 菜单背景：一张地图的缓慢环绕
    this.game = new Game('backbone');
    this.scene.loadLevel(this.game);
    this.ui.showHud(false);
    this.ui.show('menu', false);
    this.ui.stack = ['menu'];
    $('boot').remove();
    requestAnimationFrame((t) => this.tick(t));
  }

  // ------------------------------------------------------------ 界面流转
  onScreen(name) {
    if (this.mode !== 'battle') return;
    if (name === 'pause' || name === 'codex' || name === 'help' || name === 'settings' || name === 'result') {
      if (!this.paused) { this.wasPaused = false; this.paused = true; }
    } else if (name === null) {
      if (!this.wasPaused) this.paused = false;
    }
    if (name === 'codex') this.ui.buildCodex();
    if (name === 'settings') this.ui.buildSettings();
    if (name === 'help') this.ui.buildHelp();
  }

  startLevel(id) {
    this.audio.init();
    this.demo.stop();
    this.mode = 'battle';
    this.game = new Game(id);
    this.known = new Set();
    this.scene.loadLevel(this.game);
    this.ui.clearLog();
    this.ui.showHud(true);
    this.ui.show(null);
    this.ui.setLevelInfo(this.game.map);
    this.paused = false; this.wasPaused = false;
    this.setSpeed(1);
    this.cancelAct(true);
    this.select(null);
    this.updateInsets();
    this.scene.resetCamera(true);
    this.resultAt = 0;
    this.audio.setTheme(this.game.map.theme);
    this.ui.log(`守护进程已接入「${this.game.map.name}」，等待入侵流量`, 'good');
    this.ui.log(this.game.map.design, 'warn');
    this.ui.setHint(DEFAULT_HINT);
  }

  restart() {
    if (!this.game) return;
    this.demo.stop();
    this.mode = 'battle';
    this.game.restart();
    this.known = new Set();
    this.scene.loadLevel(this.game);
    this.ui.clearLog();
    this.ui.showHud(true);
    this.ui.show(null);
    this.ui.setLevelInfo(this.game.map);
    this.paused = false; this.wasPaused = false;
    this.cancelAct(true);
    this.select(null);
    this.updateInsets();
    this.scene.resetCamera(true);
    this.resultAt = 0;
    this.ui.log(`重新开始「${this.game.map.name}」`, 'good');
    this.ui.setHint(DEFAULT_HINT);
  }

  toLevels() { this.demo.stop(); this.mode = 'menu'; this.ui.showHud(false); this.ui.stack = ['menu']; this.ui.show('levels', false); this.ui.showHud(false); }
  toMenu() { this.demo.stop(); this.mode = 'menu'; this.ui.showHud(false); this.ui.stack = ['menu']; this.ui.show('menu', false); this.cancelAct(true); }

  startDemo(id) {
    this.audio.init();
    this.mode = 'demo';
    this.ui.showHud(true);
    this.ui.show(null);
    this.ui.setHint('');
    this.demo.start(id);
    this.ui.setLevelInfo(this.game.map, true);
    this.ui.buildDemoCards();
  }

  exitDemo() { this.demo.stop(); this.toMenu(); }

  nextWave() {
    if (this.mode !== 'battle' || !this.game) return;
    this.game.startNextWave();
    this.audio.play('click');
  }

  setSpeed(n) {
    this.speed = n;
    for (const b of document.querySelectorAll('.speed')) b.classList.toggle('on', +b.dataset.speed === n);
  }

  togglePause() {
    if (this.mode !== 'battle') return;
    if (this.ui.screen) return;
    this.paused = !this.paused;
    this.audio.play('click');
  }

  setQuality(q) {
    this.quality = q;
    this.scene.renderer.shadowMap.enabled = q !== 'low';
    this.scene.env.key.castShadow = q === 'high';
    this.scene.bloom.enabled = q !== 'low';
    this.scene._buildComposer();
    try { localStorage.setItem('nsdef-quality', q); } catch (e) { /* ignore */ }
  }

  syncMute() { const b = $('btn-mute'); b.classList.toggle('on', this.audio.muted); b.textContent = this.audio.muted ? '✕' : '♪'; }

  updateInsets() {
    const r = (id) => $(id).getBoundingClientRect();
    const hud = $('hud');
    if (hud.classList.contains('hidden')) { this.scene.insets = { l: 0, r: 0, t: 0, b: 0 }; return; }
    const w = window.innerWidth, h = window.innerHeight;
    this.scene.insets = { l: r('leftcol').right + 8, r: w - r('selpanel').left + 8, t: r('topbar').bottom + 12, b: h - r('bottom').top + 6 };
  }

  // ------------------------------------------------------------ 选中与操作
  select(sel) {
    this.ui.setSelection(sel);
    this.scene.setSelection(sel);
    if (sel) this.audio.play('hover');
  }

  upgradeSel(branch = null) {
    const sel = this.ui.sel, g = this.game;
    if (!sel || sel.kind !== 'tower' || !g) return;
    const t = g.towerById.get(sel.id);
    if (t && g.upgrade(t, branch)) this.ui._renderSel();
  }

  castSel() {
    const sel = this.ui.sel, g = this.game;
    if (!sel || sel.kind !== 'tower' || !g) return;
    const t = g.towerById.get(sel.id);
    if (t) g.castSkill(t);
  }

  removeSel() {
    const sel = this.ui.sel, g = this.game;
    if (!sel || sel.kind !== 'tower' || !g) return;
    const t = g.towerById.get(sel.id);
    if (t) { g.remove(t); this.select(null); }
  }

  cancelAct(silent = false) {
    const a = this.act;
    if (a && this.ui.cards[a.type]) this.ui.cards[a.type].classList.remove('dragging', 'armed');
    this.act = null;
    const sc = this.scene;
    sc.setHover(null); sc.setRangeHover(null); sc.setRoutePreview(null); sc.setSeal(null); sc.setCells(null); sc.showValid(null);
    this.ui.hideConfirm();
    if (!silent) this.ui.setHint(DEFAULT_HINT);
  }

  cardDown(type, x, y) {
    this.audio.init();
    if (this.mode === 'menu' || this.ui.screen) return;
    const g = this.game;
    if (g.state === 'won' || g.state === 'lost') return;
    this.audio.play('click');
    this.cancelAct(true);
    this.act = { kind: 'drag', type, x0: x, y0: y, moved: false, idx: -1, ok: false, yaw: 0, pinned: -1 };
    this.ui.cards[type].classList.add('dragging');
    this.scene.showValid(type);
    const name = TOWERS[type] ? TOWERS[type].name : ITEMS[type].name;
    this.ui.setHint(`拖动「${name}」到地图上；松开鼠标完成部署（右键 / Esc 取消）`);
  }

  arm(type) {
    if (this.mode === 'menu' || this.ui.screen) return;
    const g = this.game;
    if (g.state === 'won' || g.state === 'lost') return;
    this.cancelAct(true);
    this.act = { kind: 'armed', type, idx: -1, ok: false, yaw: 0, pinned: -1 };
    this.ui.cards[type].classList.add('armed');
    this.scene.showValid(type);
    const name = TOWERS[type] ? TOWERS[type].name : ITEMS[type].name;
    this.ui.setHint(`已选中「${name}」：点击地图上的高亮位置放置（右键 / Esc 取消）`);
    this.audio.play('click');
  }

  autoYaw(idx, range) {
    const g = this.game;
    let sx = 0, sz = 0, n = 0;
    for (const k of g.entranceKeys) for (const c of g.routes[k].cells) {
      const dx = g.cx(c) - g.cx(idx), dz = g.cz(c) - g.cz(idx);
      if (Math.hypot(dx, dz) <= range) { sx += dx; sz += dz; n++; }
    }
    return n ? Math.atan2(sx, sz) : 0;
  }

  hoverAt(x, y) {
    const a = this.act, g = this.game, sc = this.scene, ui = this.ui;
    if (!a) return;
    const type = a.type;
    const def = TOWERS[type], item = ITEMS[type];
    if (a.kind === 'facing') {
      const p = sc.cellScreen(a.idx, 0.5);
      if (Math.hypot(x - p.x, y - p.y) > 6) a.yaw = Math.atan2(x - p.x, y - p.y);
      sc.setHover({ idx: a.idx, type, ok: true, facing: a.yaw });
      const st = towerStats('interceptor', 1, null);
      sc.setRangeHover({ x: g.cx(a.idx), z: g.cz(a.idx), y: 0.5, r: st.range, color: 0x3fe0ff, half: st.half * Math.PI / 180, facing: a.yaw });
      return;
    }
    if (item && type === 'restore') {
      const e = sc.entityAt(x, y, 44);
      const t = e && e.kind === 'tower' ? g.towerById.get(e.id) : null;
      a.tower = t; a.idx = t ? t.idx : -1;
      if (!t) { sc.setHover(null); sc.setRangeHover(null); ui.setHint('备份还原：点击一座己方塔'); a.ok = false; return; }
      const chk = g.canUseItem('restore', t);
      a.ok = chk.ok; a.reason = chk.reason;
      sc.setHover(null);
      sc.setRangeHover({ x: t.x, z: t.z, y: sc.cellTop(t.idx), r: 0.62, color: chk.ok ? 0x5dff9a : 0xff3040 });
      ui.setHint(chk.ok ? `备份还原 → ${t.def.name}：恢复 50% 生命并解除加密` : chk.reason, chk.ok ? '' : 'bad');
      return;
    }
    const plane = def ? (def.place === 'platform' ? 0.5 : (def.place === 'node' ? 0.3 : 0)) : (type === 'isolator' ? 0.3 : 0);
    const idx = sc.pickCell(x, y, plane);
    a.idx = idx;
    if (idx < 0) {
      sc.setHover(null); sc.setRangeHover(null); sc.setRoutePreview(null); sc.setSeal(null); sc.setCells(null);
      a.ok = false;
      ui.setHint(a.kind === 'drag' ? `拖动到高亮位置松开完成部署` : `点击高亮位置放置（右键 / Esc 取消）`);
      return;
    }
    const placeable = Battlefield.placeable(g, type, idx);
    if (def) {
      const chk = g.deployPreview(type, idx);
      a.ok = chk.ok && placeable; a.reason = chk.reason;
      a.yaw = type === 'interceptor' ? this.autoYaw(idx, 3) : 0;
      sc.setHover({ idx, type, ok: a.ok, facing: a.yaw });
      const st = towerStats(type, 1, null);
      const top = sc.cellTop(idx);
      if (st.range) sc.setRangeHover({ x: g.cx(idx), z: g.cz(idx), y: top, r: st.range, color: 0x3fe0ff, half: type === 'interceptor' ? st.half * Math.PI / 180 : null, facing: a.yaw });
      else if (st.lure) sc.setRangeHover({ x: g.cx(idx), z: g.cz(idx), y: top, r: st.lure, color: 0xffb347 });
      else sc.setRangeHover(null);
      const pv = chk.routePreview;
      if (placeable && pv && pv.ok) { sc.setRoutePreview(pv); sc.setSeal(null); }
      else if (placeable && pv && pv.seal) { sc.setRoutePreview(null); sc.setSeal(pv.seal); }
      else { sc.setRoutePreview(null); sc.setSeal(null); }
      if (a.ok) {
        const c = chk.cost;
        let msg = `部署${def.name}：${c.compute} 算力${c.intel ? ` + ${c.intel} 情报` : ''}`;
        if (pv && pv.changed.length) msg += ` · 改道：${pv.changed.map((k) => routeText(g, pv, k)).join('，')}`;
        if (type === 'interceptor') msg += ' · 松开后设定朝向';
        ui.setHint(msg, pv && pv.changed.length ? 'warn' : '');
      } else ui.setHint(chk.reason || '这里不能部署', 'bad');
    } else if (type === 'isolator') {
      const chk = g.canUseItem('isolator', idx);
      a.ok = chk.ok; a.reason = chk.reason;
      sc.setHover({ idx, type: null, ok: chk.ok });
      sc.setRangeHover(null); sc.setCells(null);
      if (chk.ok) { sc.setRoutePreview(chk.preview); sc.setSeal(null); ui.setHint(`应急隔离器 → ${g.nodeAt[idx].name}：隔离 12 秒${chk.preview.changed.length ? ` · 改道：${chk.preview.changed.map((k) => routeText(g, chk.preview, k)).join('，')}` : ''}`, 'warn'); }
      else { sc.setRoutePreview(null); sc.setSeal(chk.seal || null); ui.setHint(chk.reason, 'bad'); }
    } else if (type === 'downgrade') {
      const cells = g.itemCells('downgrade', idx);
      const chk = cells.length ? g.canUseItem('downgrade', idx) : { ok: false, reason: '协议降级只能投放在链路上' };
      a.ok = chk.ok; a.reason = chk.reason; a.cells = cells;
      sc.setHover({ idx, type: null, ok: chk.ok });
      sc.setRangeHover(null);
      sc.setCells(cells);
      if (chk.ok) { sc.setRoutePreview(chk.preview); ui.setHint(`协议降级：${cells.length} 格链路使用旧协议 10 秒${chk.preview.changed.length ? ` · 改道：${chk.preview.changed.map((k) => routeText(g, chk.preview, k)).join('，')}` : ' · 路线不变'}`, 'warn'); }
      else { sc.setRoutePreview(null); ui.setHint(chk.reason, 'bad'); }
    }
  }

  place() {
    const a = this.act, g = this.game;
    if (!a) return;
    if (ITEMS[a.type]) { this.pin(); return; }
    if (a.idx < 0) { this.cancelAct(); return; }
    if (!a.ok) {
      this.ui.toast(`无法部署：${a.reason || '这里不能部署'}`, 'bad');
      this.audio.play('deny');
      if (a.kind === 'drag') this.cancelAct();
      return;
    }
    if (a.type === 'interceptor') {
      a.kind = 'facing';
      this.ui.setHint('移动鼠标设定拦截器的朝向，再点击一次确认（右键 / Esc 取消）');
      this.hoverAt(this.mx ?? 0, this.my ?? 0);
      return;
    }
    const t = g.deploy(a.type, a.idx);
    if (t) { this.cancelAct(true); this.select({ kind: 'tower', id: t.id }); this.ui.setHint(DEFAULT_HINT); }
  }

  pin() {
    const a = this.act, g = this.game;
    if (!a.ok) { this.ui.toast(`无法使用：${a.reason || '位置无效'}`, 'bad'); this.audio.play('deny'); return; }
    const target = a.type === 'restore' ? a.tower : a.idx;
    if (a.pinned === target) { this.confirmAct(); return; }
    a.pinned = target;
    a.kind = 'item';
    const name = ITEMS[a.type].name;
    const where = a.type === 'restore' ? a.tower.def.name : (g.nodeAt[a.idx] ? g.nodeAt[a.idx].name : '所选链路');
    this.ui.showConfirm(`${name} → ${where}：确认投放？`, () => this.confirmAct());
    this.ui.setHint(`已选定位置，再次点击同一位置或按 Enter 确认投放`, 'warn');
    this.audio.play('click');
  }

  confirmAct() {
    const a = this.act, g = this.game;
    if (!a || a.pinned === -1) return;
    const target = a.type === 'restore' ? a.tower : a.pinned;
    if (g.useItem(a.type, target)) { this.cancelAct(true); this.ui.setHint(DEFAULT_HINT); }
  }

  pointerMove(x, y) {
    this.mx = x; this.my = y;
    if (this.orbit) {
      const dx = x - this.orbit.x, dy = y - this.orbit.y;
      this.orbit.x = x; this.orbit.y = y;
      if (this.orbit.shift) this.scene.panBy(dx, dy); else this.scene.orbitBy(dx, dy);
      return;
    }
    if (this.act && this.mode !== 'menu') {
      const a = this.act;
      if (a.kind === 'drag' && !a.moved && Math.hypot(x - a.x0, y - a.y0) > 6) a.moved = true;
      this.hoverAt(x, y);
    }
  }

  pointerDown(button, x, y, shift = false) {
    this.audio.init();
    this.mx = x; this.my = y;
    if (button === 1) { this.orbit = { x, y, shift }; return; }
    if (button === 2) { if (this.act) { this.cancelAct(); this.audio.play('click'); } return; }
    if (this.mode === 'menu' || this.ui.screen) return;
    const g = this.game;
    const a = this.act;
    if (a && a.kind === 'facing') {
      const t = g.deploy('interceptor', a.idx, a.yaw);
      this.cancelAct(true);
      if (t) { this.select({ kind: 'tower', id: t.id }); this.ui.setHint(DEFAULT_HINT); }
      return;
    }
    if (a && (a.kind === 'armed' || a.kind === 'item')) { this.hoverAt(x, y); this.place(); return; }
    const ent = this.scene.entityAt(x, y);
    if (ent) { this.select(ent); return; }
    const idx = this.scene.pickCell(x, y, 0.2);
    if (idx >= 0 && g.type[idx] !== CELL.VOID) this.select({ kind: 'cell', idx });
    else this.select(null);
  }

  pointerUp(x, y) {
    if (this.orbit) { this.orbit = null; return; }
    const a = this.act;
    if (!a || this.mode === 'menu') return;
    if (a.kind === 'drag') {
      this.ui.cards[a.type].classList.remove('dragging');
      if (!a.moved) {
        a.kind = 'armed';
        this.ui.cards[a.type].classList.add('armed');
        const name = TOWERS[a.type] ? TOWERS[a.type].name : ITEMS[a.type].name;
        this.ui.setHint(`已选中「${name}」：点击地图上的高亮位置放置（右键 / Esc 取消）`);
        return;
      }
      this.hoverAt(x, y);
      this.place();
    }
  }

  // ------------------------------------------------------------ 输入绑定
  _bind() {
    const cv = this.canvas;
    window.addEventListener('resize', () => { this.scene.resize(window.innerWidth, window.innerHeight); this.updateInsets(); });
    window.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('pointermove', (e) => this.pointerMove(e.clientX, e.clientY));
    window.addEventListener('pointerup', (e) => this.pointerUp(e.clientX, e.clientY));
    cv.addEventListener('pointerdown', (e) => { e.preventDefault(); cv.focus(); if (this.mode === 'demo') return; this.pointerDown(e.button, e.clientX, e.clientY, e.shiftKey); });
    cv.addEventListener('wheel', (e) => { e.preventDefault(); if (this.mode === 'demo') return; this.scene.zoomBy(e.deltaY, e.clientX, e.clientY); }, { passive: false });
    window.addEventListener('keydown', (e) => this.onKey(e));
    window.addEventListener('keyup', (e) => { if (e.key === 'Shift' && this.orbit) this.orbit.shift = false; });
    $('btn-pause').addEventListener('click', () => this.togglePause());
    for (const b of document.querySelectorAll('.speed')) b.addEventListener('click', () => { this.setSpeed(+b.dataset.speed); this.audio.play('click'); });
    $('btn-view').addEventListener('click', () => { this.scene.resetCamera(); this.audio.play('click'); });
    $('btn-mute').addEventListener('click', () => { this.audio.init(); this.audio.setMuted(!this.audio.muted); this.syncMute(); });
    $('btn-menu').addEventListener('click', () => { if (this.mode === 'battle') { this.audio.play('click'); this.ui.show(this.ui.screen ? null : 'pause'); } });
    $('btn-exit-demo').addEventListener('click', () => this.exitDemo());
    $('pz-resume').addEventListener('click', () => this.ui.show(null));
    $('pz-restart').addEventListener('click', () => this.restart());
    $('pz-codex').addEventListener('click', () => this.ui.show('codex'));
    $('pz-help').addEventListener('click', () => this.ui.show('help'));
    $('pz-settings').addEventListener('click', () => this.ui.show('settings'));
    $('pz-levels').addEventListener('click', () => this.toLevels());
    $('rp-restart').addEventListener('click', () => this.restart());
    $('rp-levels').addEventListener('click', () => this.toLevels());
    $('rp-menu').addEventListener('click', () => this.toMenu());
    for (const b of document.querySelectorAll('[data-go]')) b.addEventListener('click', () => { this.audio.init(); this.audio.play('click'); this.ui.show(b.dataset.go); });
    for (const b of document.querySelectorAll('[data-back]')) b.addEventListener('click', () => { this.audio.play('click'); this.ui.back(); });
    this.syncMute();
  }

  onKey(e) {
    this.audio.init();
    const k = e.key;
    if (k === 'Escape') {
      if (this.mode === 'demo') { this.exitDemo(); return; }
      if (this.act) { this.cancelAct(); return; }
      if (this.ui.screen) { this.ui.back(); return; }
      if (this.mode === 'battle') this.ui.show('pause');
      return;
    }
    if (this.mode === 'menu' || this.ui.screen) return;
    const g = this.game;
    if (k === ' ') { e.preventDefault(); this.togglePause(); return; }
    if (k === 'f' || k === 'F') { this.setSpeed(this.speed >= 3 ? 1 : this.speed + 1); return; }
    if (k === 'Enter') { if (this.act && this.act.pinned !== -1) this.confirmAct(); else this.nextWave(); return; }
    if (k === 'h' || k === 'H') { this.scene.resetCamera(); return; }
    if (k >= '1' && k <= '6') { this.arm(TOWER_ORDER[+k - 1]); return; }
    const ik = { q: 'isolator', w: 'downgrade', e: 'restore' }[k.toLowerCase()];
    if (ik) { this.arm(ik); return; }
    if (k === 'u' || k === 'U') { const s = this.ui.sel; if (s && s.kind === 'tower') { const t = g.towerById.get(s.id); if (t && t.def.branches) this.upgradeSel('A'); else this.upgradeSel(); } return; }
    if (k === 'x' || k === 'X' || k === 'Delete') { this.removeSel(); return; }
    if (k === 's' || k === 'S') { this.castSel(); return; }
    if (k === 'ArrowLeft') this.scene.orbitBy(40, 0);
    else if (k === 'ArrowRight') this.scene.orbitBy(-40, 0);
    else if (k === 'ArrowUp') this.scene.orbitBy(0, 30);
    else if (k === 'ArrowDown') this.scene.orbitBy(0, -30);
    else if (k === '+' || k === '=') this.scene.zoomBy(-160, window.innerWidth / 2, window.innerHeight / 2);
    else if (k === '-' || k === '_') this.scene.zoomBy(160, window.innerWidth / 2, window.innerHeight / 2);
  }

  // ------------------------------------------------------------ 主循环
  tick(now) {
    requestAnimationFrame((t) => this.tick(t));
    const dt = Math.min(0.1, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    if (this.exportMode) return;
    this.step(dt);
  }

  step(dt) {
    this.clock += dt;
    const sc = this.scene, g = this.game;
    if ((this.mode === 'battle' || this.mode === 'demo') && g) {
      const sim = this.paused ? 0 : dt * (this.mode === 'demo' ? 1 : this.speed);
      if (this.mode === 'demo') this.demo.update(dt);
      if (sim > 0) g.update(sim);
      sc.update(sim, dt);
      this.ui.handleEvents(g.events);
      this.audio.handleEvents(g.events);
      for (const ev of g.events) {
        if (ev.type === 'newEnemy') this.known.add(ev.enemy);
        else if ((ev.type === 'won' || ev.type === 'lost') && this.mode === 'battle') this.resultAt = this.clock + 2.0;
      }
      g.events.length = 0;
      if (this.act && this.mx != null && this.mode === 'battle') this.hoverAt(this.mx, this.my);
      this.ui.refresh();
      this.ui.tick(dt);
      const boss = g.enemies.some((e) => e.isBoss);
      this.audio.intensity = g.state === 'running' ? Math.min(1, 0.25 + g.enemies.length / 30 + (boss ? 0.4 : 0)) : 0.1;
      if (this.resultAt && this.clock >= this.resultAt) { this.resultAt = 0; this.cancelAct(true); this.select(null); this.ui.showResult(g); }
    } else if (g) {
      sc.camGoal.yaw += dt * 0.03;
      sc.camDefault = false;
      sc.update(dt, dt);
      g.events.length = 0;
    }
    sc.render();
  }

  // 导出模式：按帧推进，不依赖真实时间
  advanceExport() {
    const dt = 1 / this.fps, g = this.game, sc = this.scene;
    this.clock += dt;
    this.demo.update(dt);
    g.update(dt);
    sc.update(dt, dt);
    this.ui.handleEvents(g.events);
    for (const ev of g.events) if (ev.type === 'newEnemy') this.known.add(ev.enemy);
    g.events.length = 0;
    this.ui.refresh();
    this.ui.tick(dt);
    sc.render();
  }
}

const app = new App();
window.app = app;
app.boot();

// ------------------------------------------------------------ 视频导出接口
window.videoExport = {
  runs: ['demo-1', 'demo-2', 'demo-3'],
  async begin(runId, opts = {}) {
    const fps = opts.fps || 30;
    app.exportMode = true;
    app.fps = fps;
    app.frameIdx = 0;
    app.startDemo(runId);
    // 第 0 帧：演示起始时刻
    app.demo.update(0);
    app.scene.update(0, 0);
    app.ui.refresh();
    app.ui.tick(0);
    app.scene.render();
    return { frames: Math.floor(app.demo.duration * fps) + 1 };
  },
  async frame(i) {
    let advanced = false;
    while (app.frameIdx < i) { app.advanceExport(); app.frameIdx++; advanced = true; }
    if (!advanced) app.scene.render();
    await new Promise((resolve) => {
      let done = false;
      const fin = () => { if (!done) { done = true; resolve(); } };
      requestAnimationFrame(fin);
      setTimeout(fin, 150);
    });
    return i;
  },
  end() {
    app.exportMode = false;
    app.exitDemo();
    app.last = performance.now();
  },
};
