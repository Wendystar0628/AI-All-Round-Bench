// Application shell: screens, dialogs, the frame loop and window sizing.
import { View } from './render/view.js';
import { Game } from './sim/game.js';
import { MAPS } from './sim/maps.js';
import { Session } from './session.js';
import { AudioEngine } from './audio/audio.js';
import { renderPortraits } from './ui/portraits.js';
import { titleScreen, selectScreen, demoMenu, pauseMenu, helpDialog, settingsDialog, resultScreen } from './ui/screens.js';
import { Codex } from './ui/codex.js';
import { Demo } from './demo/director.js';
import { DEMOS } from './demo/scripts.js';
import { installVideoExport } from './demo/videoExport.js';
import { h } from './ui/dom.js';

export class App {
  constructor() {
    this.canvas = document.getElementById('view');
    this.ui = document.getElementById('ui');
    this.applyScale();
    this.view = new View(this.canvas);
    this.view.resize(innerWidth, innerHeight);
    this.audio = new AudioEngine();
    this.portraits = renderPortraits();
    this.session = null;
    this.demo = null;
    this.screen = null;
    this.modal = null;
    this.menuMap = null;
    this.last = performance.now();
    this.exporting = false;
    addEventListener('resize', () => this.resize());
    // Browsers only allow sound after a user gesture.
    const unlock = () => this.audio.unlock();
    addEventListener('pointerdown', unlock, { capture: true });
    addEventListener('keydown', unlock, { capture: true });
    addEventListener('keydown', (e) => this.globalKey(e));
    this.ui.addEventListener('click', (e) => { if (e.target.closest('button')) this.audio.ui('click'); });
    this.ui.addEventListener('pointerover', (e) => { const b = e.target.closest('button, .card'); if (b && b !== this.hovered) { this.hovered = b; this.audio.ui('hover'); } });
  }

  start() {
    this.showTitle();
    requestAnimationFrame((t) => this.frame(t));
  }

  applyScale() {
    const k = Math.min(innerWidth / 1920, innerHeight / 1080);
    document.documentElement.style.fontSize = `${Math.max(12, Math.min(36, 17 * k * (k < 0.8 ? 1.08 : 1)))}px`;
  }

  resize() {
    this.applyScale();
    this.view.resize(innerWidth, innerHeight);
    if (this.session) this.session.fit();
    else this.fitMenu();
  }

  // ------------------------------------------------------------ screens
  /** A short link-up sweep between menus and battlefields (never in video export). */
  wipe(label) {
    this.wipeEl?.remove();
    this.wipeEl = null;
    if (this.exporting) return;
    const el = h('div.wipe', h('span', label));
    el.addEventListener('animationend', (e) => { if (e.animationName === 'wipeOut' && e.target === el) el.remove(); });
    this.wipeEl = el;
    this.ui.append(el);
  }

  setScreen(node) {
    this.screen?.remove();
    this.screen = node;
    if (node) this.ui.append(node);
  }

  endSession() {
    this.demo?.stop();
    this.demo = null;
    this.session?.destroy();
    this.session = null;
    this.ui.classList.remove('demo-mode');
  }

  /** A quiet battlefield turning behind the menus. */
  showBackdrop(mapId = 'intranet') {
    if (this.menuMap === mapId && this.view.world && this.menuGame) return;
    this.menuMap = mapId;
    this.view.setMap(MAPS[mapId]);
    this.menuGame = new Game(MAPS[mapId]);
    this.fitMenu();
    this.menuT = 0;
    this.audio.scene('menu');
  }

  fitMenu() {
    if (!this.view.world) return;
    this.view.fit({ left: innerWidth * 0.2, right: 0, top: 0, bottom: 0 }, true);
  }

  showTitle() {
    this.closeModal();
    const moved = !!(this.screen || this.session);
    this.endSession();
    this.showBackdrop();
    this.setScreen(titleScreen(this));
    if (moved) this.wipe('返回主控台');
  }

  showSelect() {
    this.closeModal();
    this.endSession();
    this.showBackdrop(this.menuMap || 'intranet');
    this.setScreen(selectScreen(this));
    this.wipe('扫描可接入防区');
  }

  showDemos() { this.openModal(demoMenu(this)); }

  startPlay(mapId) {
    this.closeModal();
    this.endSession();
    this.setScreen(null);
    this.menuMap = null;
    this.menuGame = null;
    this.session = new Session(this, mapId);
    this.audio.scene(mapId);
    this.audio.ui('start');
    this.wipe(`接入防区 // ${MAPS[mapId].name}`);
  }

  startDemo(id, chain = false) {
    this.clearModals();
    this.endSession();
    this.setScreen(null);
    this.menuMap = null;
    this.menuGame = null;
    this.demo = new Demo(this, id, { chain });
    this.audio.scene(DEMOS[id].map);
    this.wipe('实战演示 // 载入战场');
  }

  showResult(session) {
    if (session !== this.session || this.demo) return;
    this.closeModal();
    session.controller.cancel();
    session.controller.deselect();
    this.audio.ui(session.game.over === 'victory' ? 'victory' : 'defeat');
    this.setScreen(resultScreen(this, session));
    session.hud.el.classList.add('hidden');
  }

  // ------------------------------------------------------------ dialogs
  openModal(node, owner = null) {
    // a dialog opened over another one returns to it when closed
    if (this.modal && this.modal.node !== node) this.stack = [...(this.stack || []), this.modal];
    if (this.modal) this.modal.node.classList.add('hidden');
    this.modal = { node, owner };
    this.ui.append(node);
    if (this.session) { this.session.menuOpen = true; this.session.controller.cancel(); this.session.hud.hideTip(); }
  }

  closeModal(all = false) {
    if (!this.modal) return;
    this.modal.owner?.destroy?.();
    this.modal.node.remove();
    this.modal = this.stack?.pop() || null;
    if (this.modal) this.modal.node.classList.remove('hidden');
    if (all) return this.closeModal(true);
    if (!this.modal && this.session) this.session.menuOpen = false;
  }

  clearModals() { while (this.modal) this.closeModal(); }

  modalOpen() { return !!this.modal; }

  openPause() {
    if (!this.session || this.demo || this.modal || this.session.game.over) return;
    this.openModal(pauseMenu(this, this.session));
  }

  openHelp() { this.openModal(helpDialog(this)); }
  openSettings() { this.openModal(settingsDialog(this)); }

  openCodex(opts) {
    const codex = new Codex(this, opts);
    this.codex = codex;
    this.openModal(codex.el, codex);
  }

  toggleMute() { this.audio.setMuted(!this.audio.muted); }

  globalKey(e) {
    if (this.demo) { if (e.key === 'Escape') this.demo.exit(); return; }
    if (!this.modal) {
      if (!this.session && (e.key === 'm' || e.key === 'M')) this.toggleMute();
      return;
    }
    if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); this.closeModal(); }
  }

  // ------------------------------------------------------------ loop
  frame(now) {
    requestAnimationFrame((t) => this.frame(t));
    const dt = Math.min(0.05, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    if (this.exporting) return;
    this.step(dt);
  }

  step(dt) {
    if (this.demo) this.demo.tick(dt);
    else if (this.session) this.session.tick(dt);
    else if (this.view.world) {
      this.menuT += dt;
      const rig = this.view.rig;
      rig.goal.theta = Math.sin(this.menuT * 0.09) * 0.45;
      rig.goal.phi = 0.78 + Math.sin(this.menuT * 0.07) * 0.08;
      rig.goal.radius = rig.home.radius * 0.95;
      rig.update(dt);
      this.view.update(this.menuGame, 0, dt);
    }
    this.audio.update(dt, this);
    this.view.render();
  }
}

const app = new App();
window.app = app;
installVideoExport(app);
app.start();
