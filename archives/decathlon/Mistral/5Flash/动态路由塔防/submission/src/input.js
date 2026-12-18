// 输入控制：Blender 式镜头、中键环绕/平移、滚轮缩放、左键点选与拖放部署、道具投放。
import * as THREE from '../lib/three.module.js';
import { TOWERS, ITEMS } from './defs.js';
import { ICONS } from './ui.js';
import { canPlace, deployCost, itemTargetCheck } from './game.js';

export class InputController {
  constructor(ctx) {
    this.ctx = ctx; // { canvas, scene, ui, audio, getGame, actions }
    this.mode = 'idle'; // idle | cardDrag | facing | itemTarget
    this.drag = null;
    this.enabled = true;
    this.demoActive = false; // 演示期间忽略真实指针，仅接受合成输入
    this._bind();
  }

  get game() { return this.ctx.getGame(); }

  _bind() {
    const c = this.ctx.canvas;
    c.addEventListener('contextmenu', e => e.preventDefault());
    c.addEventListener('pointerdown', e => this._onPointerDown(e));
    window.addEventListener('pointermove', e => this._onPointerMove(e));
    window.addEventListener('pointerup', e => this._onPointerUp(e));
    c.addEventListener('wheel', e => { e.preventDefault(); if (this._uiBlocked() || this.demoActive) return; this.ctx.scene.zoom(e.deltaY); }, { passive: false });
    window.addEventListener('keydown', e => this._onKey(e));
    // 卡片拖拽
    document.querySelectorAll('.card[data-type]').forEach(card => {
      card.addEventListener('pointerdown', e => {
        if (e.button !== 0 || this._uiBlocked() || this.demoActive) return;
        e.preventDefault();
        this._startCardDrag(card.dataset.type, e);
      });
    });
    document.querySelectorAll('.card[data-item]').forEach(card => {
      card.addEventListener('click', e => {
        if (this._uiBlocked()) return;
        this._startItemTarget(card.dataset.item);
      });
    });
  }

  _uiBlocked() {
    const s = this.ctx.ui.screen;
    return s !== 'game' && s !== 'demo';
  }

  _startCardDrag(type, e) {
    const g = this.game;
    if (!g || g.over) return;
    const def = TOWERS[type];
    if (g.compute < (def.cost.compute ?? 0)) { this.ctx.ui.toast('算力不足', 'err'); this.ctx.audio.play('deny'); return; }
    this.mode = 'cardDrag';
    this.drag = { type, valid: false, cell: null };
    this.ctx.ui.showDragGhost(`${ICONS[type]}<div class="gn">${def.name}</div>`, e.clientX, e.clientY);
    this.ctx.audio.play('click');
    this._updateDrag(e);
  }

  _startItemTarget(itemId) {
    const g = this.game;
    if (!g || g.over) return;
    const item = ITEMS[itemId];
    const cdLeft = Math.max(0, (g.itemCd?.[itemId] ?? 0) - g.time);
    if (cdLeft > 0) { this.ctx.ui.toast(`道具冷却中（${Math.ceil(cdLeft)}s）`, 'err'); this.ctx.audio.play('deny'); return; }
    if (item.res === 'intel' ? g.intel < item.cost : g.compute < item.cost) {
      this.ctx.ui.toast((item.res === 'intel' ? '情报' : '算力') + '不足', 'err'); this.ctx.audio.play('deny'); return;
    }
    this.mode = 'itemTarget';
    this.drag = { itemId, valid: false, cell: null };
    this.ctx.ui.toast(`请选择投放位置：${item.name}（右键/Esc 取消）`, 'warn', 1.6);
    this.ctx.audio.play('click');
  }

  _onPointerDown(e) {
    if (this.demoActive && !e.__synthetic) return;
    if (this._uiBlocked()) return;
    const g = this.game;
    if (!g) return;
    if (e.button === 1) {
      e.preventDefault();
      this._mid = { x: e.clientX, y: e.clientY, shift: e.shiftKey };
      return;
    }
    if (e.button === 2) {
      // 右键取消当前模式
      this._cancelMode();
      return;
    }
    if (e.button !== 0) return;
    if (this.mode === 'facing') {
      // 确认朝向部署
      const d = this.drag;
      if (d && d.cell && d.valid) {
        this.ctx.actions.tryDeploy(d.type, d.cell, d.facing ?? 0);
      }
      this._cancelMode();
      return;
    }
    if (this.mode === 'itemTarget') {
      const d = this.drag;
      const cell = this.ctx.scene.pickCell(e.clientX, e.clientY);
      if (cell && d) {
        this.ctx.actions.tryItem(d.itemId, cell, this._pickTowerAt(cell));
      }
      this._cancelMode();
      return;
    }
    if (this.mode === 'cardDrag') return; // 由 pointerup 处理
    if (this.mode === 'cardClick') {
      // 点击式放置：点击地图确认落点
      this._updateDrag(e);
      const d = this.drag;
      const g2 = this.game;
      if (d && d.cell && d.valid) {
        if (d.type === 'interceptor') {
          this.mode = 'facing';
          this.ctx.ui.toast('移动鼠标设定拦截器朝向，左键确认，右键取消', 'warn', 2.2);
          this._updateDrag(e);
        } else {
          this.ctx.actions.tryDeploy(d.type, d.cell, 0);
          this._cancelMode();
        }
      } else if (d && d.cell) {
        if (d.disconnected && d.disconnected.length) {
          const names = d.disconnected.map(k => g2.grid.entrances[k] ? g2.grid.entrances[k].name : k).join('、');
          this.ctx.ui.toast(`无法部署：将封死入口「${names}」`, 'err');
        } else {
          this.ctx.ui.toast('无法部署在此位置', 'err');
        }
        this.ctx.audio.play('deny');
      } else {
        this._cancelMode(); // 点击地图外取消
      }
      return;
    }
    // 点选
    this._handleSelect(e);
  }

  _pickTowerAt(cell) {
    const g = this.game;
    const id = g.towerAtCell.get(cell.x + ',' + cell.y);
    return id ?? null;
  }

  _handleSelect(e) {
    const g = this.game;
    const scene = this.ctx.scene;
    // 优先拾取敌人（屏幕空间近邻）
    let bestEnemy = null, bestD = 26;
    for (const en of g.enemies) {
      const p = scene.worldToScreen(en.x, en.flying ? (en.y || 2.6) : 0.6, en.z);
      if (!p.visible) continue;
      const d = Math.hypot(p.x - e.clientX, p.y - e.clientY);
      if (d < bestD) { bestD = d; bestEnemy = en; }
    }
    if (bestEnemy) {
      this.ctx.ui.select({ kind: 'enemy', id: bestEnemy.id });
      scene.setSelection(g, { x: bestEnemy.cell.x, y: bestEnemy.cell.y });
      this.ctx.audio.play('click');
      this.showSelRange();
      return;
    }
    const cell = scene.pickCell(e.clientX, e.clientY);
    if (!cell) { this.ctx.ui.select(null); scene.setSelection(g, null); this.showSelRange(); return; }
    const tId = g.towerAtCell.get(cell.x + ',' + cell.y);
    if (tId) {
      this.ctx.ui.select({ kind: 'tower', id: tId });
      this.ctx.audio.play('click');
    } else {
      this.ctx.ui.select({ kind: 'cell', x: cell.x, y: cell.y });
      this.ctx.audio.play('click');
    }
    scene.setSelection(g, cell);
    this.showSelRange();
  }

  _onPointerMove(e) {
    this._lastMouse = { x: e.clientX, y: e.clientY };
    if (this.demoActive && !e.__synthetic) return;
    if (this._mid) {
      const dx = e.clientX - this._mid.x, dy = e.clientY - this._mid.y;
      this._mid.x = e.clientX; this._mid.y = e.clientY;
      if (this._mid.shift) this.ctx.scene.pan(dx, dy);
      else this.ctx.scene.orbit(dx, dy);
      return;
    }
    if (this.mode === 'cardDrag' || this.mode === 'cardClick' || this.mode === 'facing') this._updateDrag(e);
    else if (this.mode === 'itemTarget') this._updateItemTarget(e);
  }

  _updateDrag(e) {
    const g = this.game;
    const scene = this.ctx.scene;
    const d = this.drag;
    if (!d) return;
    this.ctx.ui.showDragGhost(`${ICONS[d.type]}<div class="gn">${TOWERS[d.type].name}</div>`, e.clientX, e.clientY);
    if (this.mode === 'facing') {
      // 朝向模式：锁定落点格，仅用鼠标位置设定朝向
      const cell = d.cell;
      if (!cell) return;
      const w = g.grid.cellToWorld(cell.x, cell.y);
      const rect = this.ctx.canvas.getBoundingClientRect();
      const ndc = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
      scene.raycaster.setFromCamera(ndc, scene.camera);
      const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -scene.groundHeight(g, cell.x, cell.y));
      const pt = new THREE.Vector3();
      if (scene.raycaster.ray.intersectPlane(plane, pt)) {
        d.facing = Math.atan2(pt.x - w.x, pt.z - w.z);
      }
      const def = TOWERS[d.type];
      scene.showRange(g, cell.x, cell.y, def.range, d.facing ?? 0, def.fov, 0x4fd8ff);
      d.valid = true;
      return;
    }
    const cell = scene.pickCell(e.clientX, e.clientY);
    d.cell = cell;
    if (!cell) { d.valid = false; scene.hideRange(); return; }
    const chk = canPlace(g, d.type, cell.x, cell.y);
    let ok = chk.ok;
    if (ok) {
      const cost = deployCost(g, d.type, cell.x, cell.y);
      if (g.compute < (cost.compute ?? 0) || g.intel < (cost.intel ?? 0)) ok = false;
    }
    // 节点隔离预览路线；会封死入口时实时标红
    let disconnected = [];
    if (chk.isNode && ok) {
      const preview = this.ctx.actions.previewIsolation(cell);
      if (preview) {
        disconnected = preview.disconnected || [];
        if (disconnected.length) ok = false;
        scene.setPreview(g, preview.routes, preview.changed);
      }
    } else {
      scene.setPreview(g, null);
    }
    d.valid = ok;
    d.disconnected = disconnected;
    const def = TOWERS[d.type];
    if (def.range) scene.showRange(g, cell.x, cell.y, def.range, null, null, ok ? 0x4fd8ff : 0xff5a6a);
    else if (def.taunt) scene.showRange(g, cell.x, cell.y, def.taunt, null, null, ok ? 0xffc84a : 0xff5a6a);
    else scene.showRange(g, cell.x, cell.y, 1.2, null, null, ok ? 0x4fd8ff : 0xff5a6a);
  }

  _updateItemTarget(e) {
    const g = this.game;
    const scene = this.ctx.scene;
    const d = this.drag;
    if (!d) return;
    const cell = scene.pickCell(e.clientX, e.clientY);
    d.cell = cell;
    if (!cell) { scene.hideRange(); return; }
    const item = ITEMS[d.itemId];
    if (d.itemId === 'downgrade') {
      scene.showRange(g, cell.x, cell.y, item.radius, null, null, 0xffb054);
    } else if (d.itemId === 'isolator') {
      const chk = itemTargetCheck(g, 'isolator', cell.x, cell.y);
      d.valid = chk.ok;
      scene.showRange(g, cell.x, cell.y, 1.4, null, null, chk.ok ? 0xff5a6a : 0x888888);
      if (chk.ok) {
        const preview = this.ctx.actions.previewIsolation(cell);
        if (preview) scene.setPreview(g, preview.routes, preview.changed);
      }
    } else if (d.itemId === 'restore') {
      const tId = this._pickTowerAt(cell);
      d.valid = !!tId;
      scene.showRange(g, cell.x, cell.y, 1.4, null, null, tId ? 0x5aff9a : 0x888888);
    }
  }

  _onPointerUp(e) {
    if (this.demoActive && !e.__synthetic) return;
    if (e.button === 1) { this._mid = null; return; }
    if (e.button !== 0) return;
    if (this.mode === 'cardDrag') {
      const d = this.drag;
      const g = this.game;
      if (d && !d.cell) {
        // 未移入地图：视为点击选卡，进入点击放置模式
        this.mode = 'cardClick';
        this.ctx.ui.toast(`点击地图放置「${TOWERS[d.type].name}」，右键/Esc 取消`, 'warn', 2.4);
        return;
      }
      if (d && d.cell && d.valid) {
        const def = TOWERS[d.type];
        if (d.type === 'interceptor') {
          // 进入朝向设定模式
          this.mode = 'facing';
          this.ctx.ui.toast('移动鼠标设定拦截器朝向，左键确认，右键取消', 'warn', 2.2);
          this._updateDrag(e);
          return;
        }
        this.ctx.actions.tryDeploy(d.type, d.cell, 0);
      } else if (d && d.cell) {
        if (d.disconnected && d.disconnected.length) {
          const names = d.disconnected.map(k => g.grid.entrances[k] ? g.grid.entrances[k].name : k).join('、');
          this.ctx.ui.toast(`无法部署：将封死入口「${names}」`, 'err');
        } else {
          this.ctx.ui.toast('无法部署在此位置', 'err');
        }
        this.ctx.audio.play('deny');
      }
      this._cancelMode();
    }
  }

  _cancelMode() {
    if (this.mode === 'idle') return;
    this.mode = 'idle';
    this.drag = null;
    this.ctx.ui.hideDragGhost();
    this.ctx.scene.hideRange();
    this.ctx.scene.setPreview(this.game, null);
    this.showSelRange();
  }

  cancel() { this._cancelMode(); }

  // 快捷键进入点击放置模式
  startClickPlacement(type) {
    const g = this.game;
    if (!g || g.over || this._uiBlocked()) return;
    if (this.mode !== 'idle') this._cancelMode();
    const def = TOWERS[type];
    if (g.compute < (def.cost.compute ?? 0)) { this.ctx.ui.toast('算力不足', 'err'); this.ctx.audio.play('deny'); return; }
    this.mode = 'cardClick';
    this.drag = { type, valid: false, cell: null };
    const m = this._lastMouse || { x: window.innerWidth / 2, y: window.innerHeight / 2 };
    this.ctx.ui.showDragGhost(`<span style="display:none"></span><div class="gn">${def.name}</div>`, m.x, m.y);
    this.ctx.ui.toast(`点击地图放置「${def.name}」，右键/Esc 取消`, 'warn', 2.2);
    this.ctx.audio.play('click');
  }

  // 显示当前选中塔的射程（选择后、升级后、取消拖拽后调用）
  showSelRange() {
    const g = this.game;
    const sel = this.ctx.ui.sel;
    const scene = this.ctx.scene;
    if (!g || !sel || sel.kind !== 'tower') { scene.hideRange(); return; }
    const t = g.towers.find(x => x.id === sel.id);
    if (!t) { scene.hideRange(); return; }
    const def = TOWERS[t.type];
    let range = null, facing = null, fov = null;
    if (t.type === 'interceptor') {
      const b = t.level === 2 && t.branch ? def.branches[t.branch] : null;
      range = b ? b.range : def.range; facing = t.facing; fov = def.fov;
    } else if (t.type === 'sandbox' || t.type === 'repair') {
      range = t.level === 2 ? def.levels[1].range : def.range;
    } else if (t.type === 'firewall') {
      range = g.grid.at(t.x, t.y) === 'N' ? def.nodeRange : def.range;
    } else if (t.type === 'honeypot') {
      range = t.branch === 'a' ? def.branches.a.taunt : def.taunt;
    }
    if (range) scene.showRange(g, t.x, t.y, range, facing, fov, 0x4fd8ff);
    else scene.hideRange();
  }

  // ---- 演示用合成输入（走与真实输入相同的代码路径）----
  _syn(x, y, extra = {}) { return { clientX: x, clientY: y, button: 0, preventDefault() {}, shiftKey: false, __synthetic: true, ...extra }; }
  demoPressCard(type, x, y) { this._startCardDrag(type, this._syn(x, y)); }
  demoMove(x, y) { this._onPointerMove(this._syn(x, y)); }
  demoRelease(x, y) { this._onPointerUp(this._syn(x, y)); }
  demoClick(x, y) { this._onPointerDown(this._syn(x, y)); this._onPointerUp(this._syn(x, y)); }

  _onKey(e) {
    if (this._uiBlocked()) {
      if (e.code === 'Escape') this.ctx.actions.escape();
      return;
    }
    const g = this.game;
    switch (e.code) {
      case 'Space': e.preventDefault(); this.ctx.actions.pause(); break;
      case 'Digit1': this.ctx.actions.speed(1); break;
      case 'Digit2': this.ctx.actions.speed(2); break;
      case 'Digit3': this.ctx.actions.speed(3); break;
      case 'Home': this.ctx.actions.defaultView(); break;
      case 'KeyQ': this.startClickPlacement('firewall'); break;
      case 'KeyW': this.startClickPlacement('honeypot'); break;
      case 'KeyE': this.startClickPlacement('gap'); break;
      case 'KeyR': this.startClickPlacement('interceptor'); break;
      case 'KeyT': this.startClickPlacement('sandbox'); break;
      case 'KeyY': this.startClickPlacement('repair'); break;
      case 'KeyZ': this._startItemTarget('isolator'); break;
      case 'KeyX': this._startItemTarget('downgrade'); break;
      case 'KeyC': this._startItemTarget('restore'); break;
      case 'Escape':
        if (this.mode !== 'idle') this._cancelMode();
        else this.ctx.actions.escape();
        break;
      default: break;
    }
  }
}
