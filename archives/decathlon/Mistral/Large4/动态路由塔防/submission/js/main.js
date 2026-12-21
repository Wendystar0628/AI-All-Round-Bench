// ============ 主控: 屏幕流转 / 游戏循环 / 输入 / 演示 / videoExport ============
import { MAPS, TOWERS, ENEMIES, BOSSES, ITEMS, WAVES, ECON } from './data.js';
import { Sim } from './sim.js';
import { Renderer3D } from './render3d.js';
import { AudioSys } from './audio.js';
import { UI } from './ui.js';
import { DEMOS, DemoRunner } from './demos.js';

const FIXED = 1 / 60;

class Game {
  constructor() {
    this.canvas = document.getElementById('gl');
    this.renderer = new Renderer3D(this.canvas);
    this.audio = new AudioSys();
    this.ui = new UI(this);
    this.sim = null;
    this.mode = 'menu'; // menu | game | demo | export
    this.speed = 1;
    this.paused = false;
    this.acc = 0;
    this.demo = null;
    this.export = null;
    this.aimMode = null; // {type, x, z}
    this.drag = null;    // {kind:'tower'|'item', id, ghost}
    this.hoverCell = null;
    this._bindInput();
    this._bindFirstGesture();
    this.ui.show('screen-menu');
    this._loop = this._loop.bind(this);
    requestAnimationFrame(this._loop);
    window.addEventListener('resize', () => this.renderer.resize());
    this._installVideoExport();
  }

  _bindFirstGesture() {
    const start = () => { this.audio.start(); window.removeEventListener('pointerdown', start); window.removeEventListener('keydown', start); };
    window.addEventListener('pointerdown', start);
    window.addEventListener('keydown', start);
  }

  // ---------- 屏幕流转 ----------
  startLevel(i) {
    this.mapIdx = i;
    this.sim = new Sim(i, (Math.random() * 1e9) | 0);
    this.renderer.loadMap(this.sim);
    this.audio.setMap(i);
    this.mode = 'game';
    this.paused = false; this.speed = 1; this.acc = 0;
    this.ui.show(null);
    this.ui.hideSelect();
    document.getElementById('btn-speed').textContent = '1×';
    document.getElementById('btn-pause').textContent = '⏸';
    this.ui.toast(`作战开始: ${MAPS[i].name}`, 'good');
  }
  restartLevel() { if (this.mapIdx !== undefined) this.startLevel(this.mapIdx); }
  quitToLevels() { this.mode = 'menu'; this.sim = null; this.ui.show('screen-levels'); }
  quitToMenu() { this.mode = 'menu'; this.sim = null; this.ui.show('screen-menu'); }
  demoList() { return DEMOS.map(d => ({ id: d.id, name: d.name, sub: d.sub, desc: d.desc, dur: d.dur })); }
  startDemo(id) {
    const def = DEMOS.find(d => d.id === id);
    this.mapIdx = def.mapIdx;
    this.sim = new Sim(def.mapIdx, 1234);
    def.setup(this.sim);
    this.renderer.loadMap(this.sim);
    this.audio.setMap(def.mapIdx);
    this.demo = new DemoRunner(this, def);
    this.mode = 'demo';
    this.paused = false; this.speed = 1; this.acc = 0;
    this.ui.show(null);
    this.ui.demoBar(`▶ ${def.name} — 实战演示 (可随时退出)`);
    this.ui.hideSelect();
  }
  exitDemo() {
    if (this.demo) this.demo.end();
    this.demo = null;
    this.mode = 'menu';
    this.sim = null;
    this.ui.demoBar(null);
    this.ui.show('screen-demos');
  }

  // ---------- 操作 ----------
  toggleSpeed() {
    this.speed = this.speed === 1 ? 2 : this.speed === 2 ? 3 : 1;
    document.getElementById('btn-speed').textContent = this.speed + '×';
    this.audio.ui();
  }
  togglePause() {
    this.paused = !this.paused;
    document.getElementById('btn-pause').textContent = this.paused ? '▶' : '⏸';
    document.getElementById('btn-pause').classList.toggle('active', this.paused);
  }
  resetView() { this.renderer.resetCamera(); }
  selectTower(t) { this.ui.showSelect('tower', t); }
  selectEnemy(e) { this.ui.showSelect('enemy', e); }
  selectCell(c) { this.ui.showSelect('cell', c); }
  upgradeSelected() {
    const s = this.ui.sel; if (!s || s.kind !== 'tower') return;
    const r = this.sim.upgradeTower(s.ref);
    if (!r.ok) { this.ui.toast(r.msg, 'bad'); this.audio.denied(); }
    else { this.audio.upgrade(); this.ui.toast('设备升级到 Lv2', 'good'); }
    this.ui.refreshSelect();
  }
  chooseBranchSelected(i) {
    const s = this.ui.sel; if (!s || s.kind !== 'tower') return;
    const r = this.sim.chooseBranch(s.ref, i);
    if (!r.ok) { this.ui.toast(r.msg, 'bad'); this.audio.denied(); }
    else { this.audio.upgrade(); this.ui.toast('分支已选择: ' + s.ref.def.branches[i].name, 'good'); }
    this.ui.refreshSelect();
  }
  useSkillSelected() {
    const s = this.ui.sel; if (!s || s.kind !== 'tower') return;
    const r = this.sim.useSkill(s.ref);
    if (!r.ok) { this.ui.toast(r.msg, 'bad'); this.audio.denied(); }
    else this.audio.skill();
    this.ui.refreshSelect();
  }
  sellSelected() {
    const s = this.ui.sel; if (!s || s.kind !== 'tower') return;
    const t = s.ref;
    this.ui.confirm('撤下设备', `确认撤下 <b>${t.def.name}</b> (${t.x},${t.z})? 将退还部分算力。`, (ok) => {
      if (!ok) return;
      const refund = this.sim.sellTower(t);
      this.audio.sell();
      this.ui.toast(`已撤下, 退还 ⚡${refund}`, 'good');
      this.ui.hideSelect();
    });
  }

  // 部署(玩家拖放与演示共用)
  tryDeploy(kind, x, z) {
    if (kind === 'interceptor') { this.aimMode = { type: 'interceptor', x, z }; return { aim: true }; }
    const res = this.sim.deployTower(kind, x, z, 0);
    if (!res.ok) { this.ui.toast(res.msg, 'bad'); this.audio.denied(); }
    else { this.audio.deploy(); this.ui.toast(`${res.tower.def.name} 部署成功`, 'good'); }
    return res;
  }
  confirmAim(facing) {
    const a = this.aimMode; this.aimMode = null;
    if (!a) return;
    const res = this.sim.deployTower(a.type, a.x, a.z, facing);
    if (!res.ok) { this.ui.toast(res.msg, 'bad'); this.audio.denied(); }
    else { this.audio.deploy(); this.ui.toast('拦截器部署成功', 'good'); }
  }
  tryItem(itemId, x, z) {
    const res = this.sim.useItem(itemId, x, z);
    if (!res.ok) { this.ui.toast(res.msg, 'bad'); this.audio.denied(); }
    else {
      if (itemId === 'downgrade') this.audio.downgrade();
      if (itemId === 'isolator') this.audio.isolate();
      if (itemId === 'restore') this.audio.restore();
      this.ui.toast(ITEMS[itemId].name + ' 已生效', 'good');
    }
    return res;
  }

  // ---------- 输入 ----------
  _bindInput() {
    const cv = this.canvas;
    let mmb = null;
    cv.addEventListener('contextmenu', e => e.preventDefault());
    cv.addEventListener('pointerdown', (e) => {
      if (this.mode === 'menu') return;
      if (e.button === 1) { mmb = { x: e.clientX, y: e.clientY, pan: e.shiftKey }; cv.setPointerCapture(e.pointerId); }
      else if (e.button === 2) { mmb = { x: e.clientX, y: e.clientY, pan: false }; cv.setPointerCapture(e.pointerId); }
      else if (e.button === 0) {
        if (this.aimMode) {
          const cell = this.renderer.screenToCell(e.clientX, e.clientY);
          if (cell) {
            const dx = cell.x - this.aimMode.x, dz = cell.z - this.aimMode.z;
            this.confirmAim(Math.atan2(dz, dx));
          }
          return;
        }
        this._lmb = { x: e.clientX, y: e.clientY, moved: false };
      }
    });
    cv.addEventListener('pointermove', (e) => {
      if (mmb) {
        const dx = e.clientX - mmb.x, dy = e.clientY - mmb.y;
        mmb.x = e.clientX; mmb.y = e.clientY;
        if (e.shiftKey || mmb.pan) this.renderer.panCam(dx, dy);
        else this.renderer.rotateCam(dx, dy);
        return;
      }
      if (this._lmb) {
        if (Math.hypot(e.clientX - this._lmb.x, e.clientY - this._lmb.y) > 6) this._lmb.moved = true;
      }
      // 悬停预览
      if (this.drag && this.mode !== 'menu') this.updateDragPreview(e.clientX, e.clientY);
      else if (this.mode !== 'menu') {
        const cell = this.renderer.screenToCell(e.clientX, e.clientY);
        this.hoverCell = cell;
      }
    });
    cv.addEventListener('pointerup', (e) => {
      if (e.button === 1 || e.button === 2) { mmb = null; return; }
      if (e.button === 0 && this._lmb && !this._lmb.moved) this.clickSelect(e.clientX, e.clientY);
      this._lmb = null;
    });
    cv.addEventListener('wheel', (e) => { e.preventDefault(); this.renderer.zoomCam(e.deltaY > 0 ? 1.12 : 0.89); }, { passive: false });
    // 卡片拖拽
    document.addEventListener('pointerdown', (e) => {
      const card = e.target.closest('.tcard, .item-card');
      if (!card || this.mode === 'menu') return;
      if (this.mode === 'export') return;
      const isTower = card.classList.contains('tcard');
      const id = isTower ? card.dataset.type : card.dataset.item;
      if (card.classList.contains('cant') || card.classList.contains('cd')) return;
      this.drag = { kind: isTower ? 'tower' : 'item', id };
      this._makeGhost(id, isTower);
      this._moveGhost(e.clientX, e.clientY);
      e.preventDefault();
    });
    document.addEventListener('pointermove', (e) => {
      if (this.drag) this._moveGhost(e.clientX, e.clientY);
    });
    document.addEventListener('pointerup', (e) => {
      if (!this.drag) return;
      const d = this.drag; this.drag = null;
      this._removeGhost();
      this.renderer.hidePreview();
      if (this.mode === 'menu') return;
      const cell = this.renderer.screenToCell(e.clientX, e.clientY);
      if (!cell) return;
      if (d.kind === 'tower') this.tryDeploy(d.id, cell.x, cell.z);
      else this.tryItem(d.id, cell.x, cell.z);
    });
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Space') { e.preventDefault(); if (this.mode !== 'menu') this.toggleSpeed(); }
      if (e.key === 'p' || e.key === 'P') { if (this.mode !== 'menu') this.togglePause(); }
      if (e.key === 'Home') this.resetView();
      if (e.key === 'Escape') {
        if (this.aimMode) { this.aimMode = null; return; }
        if (this.mode === 'demo') this.exitDemo();
        else document.getElementById('modal-menu').classList.toggle('hidden');
      }
    });
  }
  _makeGhost(id, isTower) {
    this._removeGhost();
    const g = document.createElement('div');
    g.id = 'drag-ghost';
    const def = isTower ? TOWERS[id] : ITEMS[id];
    g.textContent = `${def.icon} ${def.name}`;
    document.body.appendChild(g);
  }
  _moveGhost(x, y) { const g = document.getElementById('drag-ghost'); if (g) { g.style.left = (x + 14) + 'px'; g.style.top = (y + 10) + 'px'; } }
  _removeGhost() { const g = document.getElementById('drag-ghost'); if (g) g.remove(); }
  updateDragPreview(x, y) {
    const cell = this.renderer.screenToCell(x, y);
    if (!cell || !this.sim) { this.renderer.hidePreview(); return; }
    const d = this.drag;
    const c = this.sim.cell(cell.x, cell.z);
    if (d.kind === 'tower') {
      const def = TOWERS[d.id];
      if ((def.nodeOnly || d.id === 'firewall') && c.type === 'N') {
        const pv = this.sim.previewIsolate(cell.x, cell.z);
        if (pv.routes) this.renderer.setPreview(pv.routes, pv.ok);
        else this.renderer.hidePreview();
      } else if (def.platform && c.type === 'P') {
        const r = d.id === 'interceptor' ? def.range : d.id === 'sandbox' ? def.detect : def.range;
        this.renderer.showRange(cell.x, cell.z, r, 0x35e0ff);
      } else if ((d.id === 'firewall' || d.id === 'honeypot') && (c.type === '.' || c.type === 'o')) {
        this.renderer.showRange(cell.x, cell.z, d.id === 'honeypot' ? def.attract : 1.2, 0xffc857);
      } else this.renderer.hidePreview();
    } else {
      const def = ITEMS[d.id];
      if (def.target === 'area') this.renderer.showRange(cell.x, cell.z, def.range, 0xffc857);
      else if (def.target === 'node' && c.type === 'N') {
        const pv = this.sim.previewIsolate(cell.x, cell.z);
        if (pv.routes) this.renderer.setPreview(pv.routes, pv.ok);
      } else if (def.target === 'tower' && c.tower) this.renderer.showRange(cell.x, cell.z, 1.2, 0x4dffa6);
      else this.renderer.hidePreview();
    }
  }
  clickSelect(x, y) {
    if (!this.sim) return;
    const cell = this.renderer.screenToCell(x, y);
    if (!cell) { this.ui.hideSelect(); return; }
    const c = this.sim.cell(cell.x, cell.z);
    if (c.tower) { this.selectTower(c.tower); this.audio.ui(); return; }
    // 敌人?
    let best = null, bd = 0.6;
    for (const e of this.sim.enemies) {
      const d = Math.hypot(e.px - cell.x, e.pz - cell.z);
      if (d < bd) { bd = d; best = e; }
    }
    if (best) { this.selectEnemy(best); this.audio.ui(); return; }
    this.selectCell(c);
    this.audio.ui();
  }

  // ---------- 事件 → 提示/音效 ----------
  handleEvents(evts) {
    for (const e of evts) {
      switch (e.type) {
        case 'wave': this.audio.wave(); this.ui.toast(`第 ${e.n}/${e.total} 波来袭${e.boss ? ' —— 检测到 BOSS' : ''}`, e.boss ? 'bad' : 'warn'); break;
        case 'waveClear': this.audio.upgrade(); this.ui.toast(`第 ${e.n} 波已肃清, 情报 +${ECON.waveIntel}`, 'good'); break;
        case 'leak': this.audio.leak(); this.ui.toast(`${(ENEMIES[e.tt] || BOSSES[e.tt] || {}).name || '敌人'} 突破出口! 中枢 -${e.dmg}`, 'bad'); break;
        case 'die': if (e.boss) { this.audio.boom(true); } else this.audio.hit(); break;
        case 'isolate': this.audio.isolate(); break;
        case 'unisolate': this.audio.unisolate(); if (e.bypass) this.ui.toast('节点旁路直通, 短期内无法再次隔离', 'warn'); break;
        case 'isoDestroyed': this.audio.boom(false); this.ui.toast('隔离器被冲毁, 节点恢复直通!', 'bad'); break;
        case 'towerDown': this.audio.boom(false); this.ui.toast('设备被摧毁!', 'bad'); if (this.ui.sel && this.ui.sel.kind === 'tower' && this.ui.sel.ref.hp <= 0) this.ui.hideSelect(); break;
        case 'atkTower': this.audio.melee(); break;
        case 'payload': this.audio.boom(false); this.ui.toast('木马载荷释放, 附近设备受损!', 'bad'); break;
        case 'reveal': this.audio.reveal(); break;
        case 'bossSkill': this.audio.bossSkill(); this.ui.toast(`Boss 技能: ${e.name}`, 'bad'); break;
        case 'phase': this.audio.boss(); this.ui.toast(`蛰影进入「${e.phase}」阶段`, 'bad'); break;
        case 'blackhole': this.audio.bossSkill(); this.ui.toast('伪路由黑洞出现, 路线改道!', 'warn'); break;
        case 'lock': this.audio.bossSkill(); this.ui.toast('运维环路段被锁死, 路线重新收敛!', 'warn'); break;
        case 'bossWarn': this.ui.toast('⚠ 蛰影正在锁死前方路段…', 'warn'); break;
        case 'summon': this.audio.alarm(); break;
        case 'replicate': break;
        case 'spawn': if (e.boss) { this.audio.boss(); this.ui.toast(`⚠ BOSS ${BOSSES[e.tt].name} 出现!`, 'bad'); } break;
        case 'win': this.audio.win(); break;
        case 'lose': this.audio.lose(); break;
      }
    }
  }

  // ---------- 主循环 ----------
  _loop() {
    requestAnimationFrame(this._loop);
    const now = performance.now();
    let dt = Math.min(0.1, (now - (this._last || now)) / 1000);
    this._last = now;
    if (this.mode === 'game' || this.mode === 'demo') {
      if (!this.paused && !this.export) {
        this.acc += dt * this.speed;
        let n = 0;
        while (this.acc >= FIXED && n < 240) {
          if (this.mode === 'demo' && this.demo) this.demo.step(FIXED);
          else if (this.sim) this.sim.step(FIXED);
          this.acc -= FIXED; n++;
        }
      }
      if (this.sim) {
        this.renderer.sync(this.sim, dt);
        this.renderer.render();
        this.ui.refreshHud(this.sim);
        this.ui.refreshCards(this.sim);
        this.ui.refreshItems(this.sim);
        this.ui.refreshSelect();
        if (this.sim.events.length) { this.handleEvents(this.sim.events); this.sim.events = []; }
        if (this.sim.over && !this._settled) {
          this._settled = true;
          const won = this.sim.over === 'won';
          setTimeout(() => this.ui.showSettle(this.sim, won), won ? 600 : 1200);
        }
        if (!this.sim.over) this._settled = false;
      }
    } else if (this.mode === 'menu') {
      // 菜单背景也渲染一个空场景氛围
      if (!this.sim) {
        if (!this._menuScene) {
          this._menuScene = new Sim(0, 7);
          this.renderer.loadMap(this._menuScene);
          this.sim = null;
        }
        this.renderer.sync(this._menuScene, dt);
        this.renderer.render();
      }
    } else if (this.mode === 'export') {
      // 导出模式: 只渲染, 不推进
      if (this.sim) { this.renderer.sync(this.sim, 0); this.renderer.render(); }
    }
  }

  // ---------- videoExport ----------
  _installVideoExport() {
    const api = {
      runs: DEMOS.map(d => d.id),
      begin: async (runId, opts) => {
        const fps = (opts && opts.fps) || 30;
        const def = DEMOS.find(d => d.id === runId);
        if (!def) throw new Error('unknown run ' + runId);
        this.export = { runId, fps, frames: Math.ceil(def.dur * fps) };
        this.startDemo(runId);
        this.mode = 'export';
        this.demo.t = 0;
        this.sim.time = 0; this.sim.stepN = 0;
        return { frames: this.export.frames };
      },
      frame: async (i) => {
        if (!this.export) throw new Error('begin first');
        const target = i / this.export.fps;
        let guard = 0;
        while (this.sim.time < target - 1e-9 && guard++ < 60 * 120) this.demo.step(FIXED);
        this.renderer.sync(this.sim, 0);
        this.renderer.render();
        this.ui.refreshHud(this.sim);
        return true;
      },
      end: async () => {
        if (this.demo) this.demo.end();
        this.demo = null; this.export = null;
        this.sim = null; this.mode = 'menu';
        this.ui.demoBar(null);
        this.ui.show('screen-menu');
        return true;
      },
    };
    window.videoExport = api;
  }
}

window.addEventListener('DOMContentLoaded', () => { window.__game = new Game(); });
