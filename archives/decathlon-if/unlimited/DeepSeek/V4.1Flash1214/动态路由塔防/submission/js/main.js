/* 应用编排：输入、战斗流程、图鉴、演示、声音事件与视频导出接口 */
(function (global) {
  'use strict';
  const CG = global.CG || (global.CG = {});
  const C = CG.CONFIG, WORLD = CG.WORLD, FIXED = 1 / 60, CELL = WORLD.CELL;
  const PI = Math.PI;

  class App {
    constructor() {
      this.activeMenuMapId = 'map1';
      this.mode = 'menu'; this.engine = null; this.activeMapId = null;
      this.audio = new CG.AudioEngine();
      this.renderer = new CG.GameRenderer(document.getElementById('webgl'));
      this.ui = new CG.GameUI(this);
      this.codexPreview = null; this.codexOpen = false; this.codexReturn = null;
      this.selection = null; this.hover = null;
      this.pointer = { x: innerWidth * 0.55, y: innerHeight * 0.55, targetCanvas: false };
      this.drag = null; this.pending = null; this.itemMode = null; this.stickyPlacement = null;
      this.routePreview = null; this.previewOnlyRoutes = false;
      this.uiModalOpen = false; this.briefingOpen = false; this.pauseOpen = false; this.reportOpen = false;
      this.camDrag = null; this.acc = 0; this.lastTs = 0; this._lastHoverT = 0;
      this.pendingReportAt = 0; this.lastStats = null; this.lastAudioSeq = 0; this.battleEndHandled = false;
      this.exportMode = false; this.video = null; this.demoRunner = null;
      this._booted = false;
      this.bindInput();
      this.enterMenu(true);
      this.initVideoExport();
      this.lastTs = performance.now();
      requestAnimationFrame((ts) => this.loop(ts));
      setTimeout(() => { this.ui.hideBoot(); this._booted = true; }, 380);
    }

    /* ============================ helpers ============================ */
    rectCenter(el) { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }
    uiTarget(sel) { const el = document.querySelector(sel); return el ? this.rectCenter(el) : null; }
    getMap(id) { return C.getMap(id); } // eslint-disable-line no-unused-vars

    onUIAction(action, data, btn) {
      this.audio.unlock();
      switch (action) {
        case 'briefing-start': this.startFromBriefing(); break;
        case 'briefing-codex': this.codexReturn = 'briefing'; this.ui.openCodex('equipment'); break;
        case 'resume': this.resumeGame(); break;
        case 'pause-restart': this.retryMap(); break;
        case 'pause-menu': this.enterMenu(false); break;
        case 'pause-codex': this.codexReturn = 'pause'; this.ui.openCodex('equipment'); break;
        case 'report-retry': this.retryMap(); break;
        case 'report-menu': this.enterMenu(false); break;
        case 'report-codex': this.codexReturn = 'report'; this.ui.openCodex('threat'); break;
        case 'speed': this.toggleSpeed(); break;
        case 'pause': this.togglePause(); break;
        case 'menu': this.openPauseMenu(); break;
        case 'reset-view': this.renderer.resetCamera(); this.audio.play('uiClick'); break;
        case 'toggle-mute': this.toggleMute(); break;
        case 'wave-start': this.startWaveNow(); break;
        case 'confirm-ok': this.confirmPending(); break;
        case 'confirm-cancel': this.cancelCurrent(); break;
        case 'rotate-left': this.rotatePendingFacing(-1); break;
        case 'rotate-right': this.rotatePendingFacing(1); break;
        case 'choose-branch': this.upgradeTower(data.id, data.branch); break;
        case 'use-skill': this.useSkill(data.id); break;
        case 'sell': this.sellTower(data.id); break;
        case 'exit-demo': this.exitDemo(); break;
        case 'deselect': this.clearSelection(); break;
        default: break;
      }
    }

    toggleMute() {
      this.audio.unlock();
      const m = !this.audio.muted; this.audio.setMuted(m); this.ui.setMutedUI(m); this.audio.play('uiClick');
    }
    setVolume(v) {
      this.audio.unlock();
      if (v > 0 && this.audio.muted) { this.audio.setMuted(false); this.ui.setMutedUI(false); }
      if (v <= 0) { this.audio.setMuted(true); this.ui.setMutedUI(true); }
      this.audio.setVolume(v); this.ui.setVolumeUI(v);
    }
    cycleSpeed() {
      if (this.mode !== 'battle' || this.reportOpen) return;
      const s = this.engine.state; s.speed = s.speed === 1 ? 2 : (s.speed === 2 ? 3 : 1);
      this.audio.play('uiClick'); this.acc = 0;
    }
    toggleSpeed() { this.cycleSpeed(); }

    /* ============================ menu / codex ============================ */
    previewMenuMap(mapId) {
      if (this.mode !== 'menu' || this.uiModalOpen || this.codexOpen) return;
      if (!C.getMap(mapId) || this.activeMenuMapId === mapId) return;
      this.activeMenuMapId = mapId; this.ui.setActiveMenuMap(mapId);
      this.renderer.enterMenu(C.getMap(mapId));
    }
    enterMenu(first) {
      if (this.mode === 'demo' && this.ui) this.ui.stopDemoUI();
      this.cancelPlacement(false);
      this.clearSelection();
      this.mode = 'menu'; this.engine = null; this.demoRunner = null;
      this.codexOpen = false; this.codexReturn = null; this.uiModalOpen = false; this.briefingOpen = false; this.pauseOpen = false; this.reportOpen = false; this.pendingReportAt = 0;
      const appEl = document.getElementById('app'); if (appEl) { appEl.classList.remove('has-boss'); appEl.classList.remove('has-confirm'); }
      if (this.ui) {
        this.ui.codexOpen = false;
        this.ui.showMenu(this.activeMenuMapId);
        if (this.codexPreview) this.codexPreview.visible = false;
      }
      this.renderer.enterMenu(C.getMap(this.activeMenuMapId));
      if (!first) this.audio.unlock();
      this.audio.setTheme('menu');
      if (!first) this.lastTs = performance.now();
    }
    onCodexCanvas(canvas) {
      if (this.codexPreview) { try { this.codexPreview.dispose(); } catch (e) {} }
      this.codexPreview = new CG.CodexPreview(canvas);
    }
    setCodexModel(kind, opts, visible) {
      if (!this.codexPreview) return;
      if (!kind) { this.codexPreview.visible = false; return; }
      this.codexPreview.visible = true; this.codexPreview.setModel(kind, opts || {}); this.codexPreview.render(0);
    }
    onCodexOpened(wasOpen) {
      this.audio.unlock(); this.codexOpen = true;
      if (this.mode === 'menu') { this.codexReturn = 'menu'; }
      else if (this.mode === 'battle') {
        if (!['briefing', 'pause', 'report'].includes(this.codexReturn)) this.codexReturn = this.pauseOpen ? 'pause' : (this.briefingOpen ? 'briefing' : (this.reportOpen ? 'report' : 'pause'));
        this.uiModalOpen = true;
        if (this.codexPreview) this.codexPreview.visible = true;
      }
    }
    onCodexClosed() {
      this.codexOpen = false;
      if (this.codexPreview) this.codexPreview.visible = false;
      if (this.mode !== 'battle') return;
      const ret = this.codexReturn; this.codexReturn = null;
      if (ret === 'briefing') { this.ui.showBriefing(this.engine); this.briefingOpen = true; this.uiModalOpen = true; }
      else if (ret === 'pause') { this.ui.showPause(this.engine); this.pauseOpen = true; this.uiModalOpen = true; }
      else if (ret === 'report') { if (this.lastStats) this.ui.showReport(this.lastStats); this.reportOpen = true; this.uiModalOpen = true; }
      else this.uiModalOpen = false;
    }

    /* ============================ battle setup ============================ */
    enterMap(mapId) {
      this.audio.unlock();
      this.activeMapId = mapId;
      this.setupBattle(mapId, { showBriefing: true });
    }
    setupBattle(mapId, opts) {
      opts = opts || {};
      const mapDef = C.getMap(mapId); if (!mapDef) return;
      if (this.mode === 'demo') this.ui.stopDemoUI();
      this.cancelPlacement(false); this.clearSelection();
      this.engine = new CG.GameEngine(mapDef, { prepTime: 18 });
      this.engine.state.activeMapId = mapId;
      this.seenEnemyKinds = new Set();
      this.mode = 'battle'; this.activeMapId = mapId;
      this.uiModalOpen = false; this.briefingOpen = false; this.pauseOpen = false; this.reportOpen = false; this.codexOpen = false; this.codexReturn = null; this.pendingReportAt = 0; this.lastStats = null; this.battleEndHandled = false;
      this.acc = 0; this.lastTs = performance.now();
      this.routePreview = null;
      this.renderer.setBattle(this.engine, { forceMap: opts.forceMap !== false });
      this.ui.resetBattleUI(this.engine);
      this.ui.updateBattle(this.engine, this);
      this.audio.unlock(); this.audio.setTheme(mapId);
      this.lastAudioSeq = this.engine.eventSeq;
      this.renderer.setSelected(null); this.renderer.clearRoutePreview(); this.renderer.clearPreview();
      if (opts.showBriefing) {
        this.briefingOpen = true; this.uiModalOpen = true;
        this.ui.showBriefing(this.engine);
      } else {
        this.ui.hideModal(); this.uiModalOpen = false;
        this.ui.toast('对局已重置：从初始局面重新开始。', 'info');
      }
    }
    startFromBriefing() {
      if (this.mode !== 'battle') return;
      this.briefingOpen = false; this.uiModalOpen = false; this.ui.hideBriefing();
      this.audio.play('uiConfirm');
      this.acc = 0; this.lastTs = performance.now();
      this.ui.toast('布防开始：拖放设备部署，或等待第 1 波自动到达。', 'info');
    }
    retryMap() {
      if (!this.activeMapId) { this.enterMenu(false); return; }
      this.ui.hideModal(); this.audio.play('uiConfirm');
      this.setupBattle(this.activeMapId, { showBriefing: false });
    }
    pauseGame() {
      if (this.mode !== 'battle' || this.uiModalOpen || this.briefingOpen || this.reportOpen || this.codexOpen) return;
      if (this.engine.state.paused) return;
      this.cancelPlacement(false);
      this.engine.state.paused = true; this.pauseOpen = true; this.uiModalOpen = true;
      this.ui.showPause(this.engine); this.audio.play('uiOpen');
    }
    openPauseMenu() {
      if (this.mode !== 'battle' || this.reportOpen || this.briefingOpen || this.codexOpen) return;
      if (this.pauseOpen) return;
      this.pauseGame();
    }
    resumeGame() {
      if (this.mode !== 'battle') return;
      this.engine.state.paused = false; this.pauseOpen = false; this.uiModalOpen = false;
      this.ui.hideModal(); this.ui.hideSystemBanner(); this.audio.play('uiClick');
      this.acc = 0; this.lastTs = performance.now();
    }
    togglePause() {
      if (this.mode !== 'battle' || this.reportOpen || this.briefingOpen || this.codexOpen) return;
      if (this.pauseOpen) this.resumeGame(); else this.pauseGame();
    }
    startWaveNow() {
      if (this.mode !== 'battle' || this.uiModalOpen || this.pauseOpen || this.reportOpen) return;
      if (this.engine.forceStartWave()) { this.audio.play('uiClick'); this.acc = 0; }
    }

    /* ============================ placement / input ============================ */
    getCell(key) { return this.engine && this.engine.state.cells.get(key); }
    defaultFacing(type, cell) {
      const W = this.engine.state.W, H = this.engine.state.H;
      return Math.atan2((H - 1) / 2 - cell.z, (W - 1) / 2 - cell.x);
    }
    baseTowerRange(type, cell) {
      const def = C.TOWER_TYPES[type];
      if (type === 'interceptor') return def.range[0];
      if (type === 'sandbox') return def.range[0];
      if (type === 'repair') return def.range[0];
      if (type === 'honeypot') return def.lureRadius[0];
      if (type === 'firewall' && cell && cell.type === 'node') return def.nodeRange;
      return 0;
    }
    makeTowerSpec(type, key, facing, chk, opts) {
      const c = this.getCell(key); if (!c) return null;
      const def = C.TOWER_TYPES[type];
      const spec = { kind: 'tower', towerType: type, level: 1, branch: null, key: key, facing: facing, valid: !!(chk && chk.ok), color: chk && chk.ok ? def.accentHex : 0xff4a4a };
      const r = this.baseTowerRange(type, c);
      if (r) { spec.range = r; if (type === 'interceptor') { spec.cone = def.cone; } }
      if (chk && chk.evalRes && !chk.evalRes.ok) spec.blockedCells = chk.evalRes.blockedCells;
      return spec;
    }
    updateTowerPlacementPreview(type, cellKey, mode) {
      const c = cellKey ? this.getCell(cellKey) : null;
      if (!c) {
        this.renderer.clearPreview(); this.renderer.clearRoutePreview(); this.routePreview = null;
        if (mode === 'drag') this.ui.showHint('拖到可部署的地块后松开 · 右键 / Esc 取消', false);
        else if (mode === 'sticky') this.ui.showHint('部署 ' + C.TOWER_TYPES[type].name + '：移动到可部署地块 · 右键 / Esc 取消', false);
        return null;
      }
      const chk = this.engine.canPlaceTower(type, cellKey);
      const facing = this.defaultFacing(type, c);
      const spec = this.makeTowerSpec(type, cellKey, facing, chk);
      this.renderer.setPreview(spec);
      if (chk.evalRes) { this.routePreview = chk.evalRes; this.renderer.setRoutePreview(chk.evalRes); } else { this.routePreview = null; this.renderer.clearRoutePreview(); }
      if (chk.ok) {
        const rangeText = type === 'interceptor' ? '朝向将在确认界面中设定' : (type === 'firewall' && c.type === 'node' ? '隔离节点并拦截相邻链路' : '');
        this.ui.showHint('预览：' + C.TOWER_TYPES[type].name + ' · ' + (c.nodeName || ({ lane: '链路', old: '旧链路', node: '交换节点', platform: '设备平台' }[c.type] || c.type)) + (rangeText ? ' · ' + rangeText : '') + ' · 松开/点击以进入确认', false);
      } else {
        this.ui.showHint('不可部署：' + chk.reason, true);
      }
      return { chk: chk, facing: facing, spec: spec };
    }
    startPendingTower(type, key, facingOverride) {
      const chk = this.engine.canPlaceTower(type, key);
      if (!chk.ok) { this.toastError(chk.reason); return false; }
      const c = this.getCell(key);
      const facing = facingOverride != null ? facingOverride : this.defaultFacing(type, c);
      if (this.drag) { this.ui.setCardDragging(this.drag.type, false); this.drag = null; }
      this.stickyPlacement = null; this.itemMode = null;
      this.ui.setCardActiveMode(type, true);
      this.pending = { kind: 'tower', type: type, key: key, facing: facing, chk: chk, cell: c };
      this.updatePendingPreview();
      this.showConfirmForPending();
      if (type === 'interceptor') this.ui.showHint('拦截器：移动鼠标 / 按 Q 或 E 调整朝向，左键或 Enter 确认，右键 / Esc 取消', false);
      else this.ui.showHint('左键或 Enter 确认部署 · 右键 / Esc 取消', false);
      this.audio.play('uiClick');
      return true;
    }
    updatePendingPreview() {
      const p = this.pending; if (!p) return;
      if (p.kind === 'tower') {
        const chk = p.chk || this.engine.canPlaceTower(p.type, p.key);
        const spec = this.makeTowerSpec(p.type, p.key, p.facing, chk);
        this.renderer.setPreview(spec);
        this.routePreview = chk && chk.evalRes ? chk.evalRes : null;
        if (this.routePreview) this.renderer.setRoutePreview(this.routePreview); else this.renderer.clearRoutePreview();
      } else if (p.kind === 'item') {
        const spec = this.makeItemSpec(p.itemId, p.target, p.pv);
        this.renderer.setPreview(spec);
        this.routePreview = p.pv && p.pv.evalRes ? p.pv.evalRes : null;
        if (this.routePreview) this.renderer.setRoutePreview(this.routePreview); else this.renderer.clearRoutePreview();
      }
    }
    makeItemSpec(itemId, target, pv) {
      if (itemId === 'protocol_downgrade') {
        const c = this.getCell(target); if (!c) return null;
        return { kind: 'downgrade', key: target, radius: C.ITEM_TYPES[itemId].radius, valid: !!(pv && pv.ok), color: pv && pv.ok ? 0xffc45c : 0xff4a4a, blockedCells: pv && pv.evalRes && !pv.evalRes.ok ? pv.evalRes.blockedCells : null };
      }
      if (itemId === 'emergency_isolator') {
        const c = this.getCell(target); if (!c) return null;
        return { kind: 'isolator', key: target, valid: !!(pv && pv.ok), color: pv && pv.ok ? 0xffa64a : 0xff4a4a, blockedCells: pv && pv.evalRes && !pv.evalRes.ok ? pv.evalRes.blockedCells : null };
      }
      if (itemId === 'backup_restore') {
        return { kind: 'backup', towerId: target, valid: !!(pv && pv.ok), color: pv && pv.ok ? 0x7dffaf : 0xff4a4a };
      }
      return null;
    }
    routeChangesText(evalRes, limit) {
      if (!evalRes) return '';
      const s = this.engine.state;
      const changed = (evalRes.changes || []).filter((c) => c.changed);
      if (!changed.length) return '<span class="hl">路线保持不变</span>';
      return changed.map((c) => {
        const exitName = s.mapDef.exits[c.exitId] || c.exitId;
        const exitChange = c.prevExit && c.prevExit !== c.exitId ? `（${c.prevExit} → ${c.exitId}）` : '';
        return `<span class="hl">${c.entrance} → ${exitName}${exitChange}</span>`;
      }).join('、') + ' 将发生改道';
    }
    pendingDescHTML() {
      const p = this.pending; if (!p) return '';
      if (p.kind === 'tower') {
        const def = C.TOWER_TYPES[p.type], c = p.cell;
        const cost = def.costC + ' 算力' + (c.type === 'node' && def.nodeIntel ? ' + ' + def.nodeIntel + ' 情报' : '');
        if (c.type === 'node') {
          const ev = p.chk && p.chk.evalRes;
          return `消耗 <span class="hl">${cost}</span>。隔离后该节点不可通行；预览：${this.routeChangesText(ev)}。确认后立即生效，节点恢复直通后有 ${C.NODE_COOLDOWN} 秒再隔离冷却。`;
        }
        let extra = '';
        if (p.type === 'interceptor') extra = `朝向 ${Math.round(p.facing * 180 / Math.PI)}°，锥形区域为实际攻击范围（±${def.cone}°，射程 ${def.range[0]} 格），可打击地面与飞行目标。`;
        else if (p.type === 'sandbox') extra = '持续检测范围内伪装/潜伏目标，并对地面敌人进行脉冲范围攻击。';
        else if (p.type === 'repair') extra = '持续治疗范围内其他受损友方塔；主动技能可提供护盾并解除加密。';
        else if (p.type === 'honeypot') extra = `吸引 ${def.lureRadius[0]} 格内会攻击塔的地面敌人，替其他设备承担攻击；不会被加密。`;
        else if (p.type === 'firewall') extra = `阻挡容量 ${def.cap[0]} 个标准单位，并还击被拦住的敌人。`;
        else if (p.type === 'gateway') extra = '低成本、高耐久、不攻击；用于控制道路，仍会被敌人攻击。';
        return `消耗 <span class="hl">${cost}</span>。${extra}`;
      }
      const itemDef = C.ITEM_TYPES[p.itemId], pv = p.pv;
      const cost = itemDef.cost + (itemDef.resource === 'intel' ? ' 情报' : ' 算力');
      if (p.itemId === 'protocol_downgrade') {
        const cells = pv && pv.cells ? pv.cells.length : 0;
        return `消耗 <span class="hl">${cost}</span>。将影响范围内 <span class="hl">${cells} 格链路</span>，持续 ${itemDef.duration} 秒；旧协议使地面敌人减速并显形，寻路成本提高。预览：${this.routeChangesText(pv && pv.evalRes)}。`;
      }
      if (p.itemId === 'emergency_isolator') {
        return `消耗 <span class="hl">${cost}</span>。临时隔离该节点 ${itemDef.duration} 秒（耐久 ${itemDef.hp}），可被敌人摧毁或冲毁，不产生守点情报。预览：${this.routeChangesText(pv && pv.evalRes)}。`;
      }
      if (p.itemId === 'backup_restore') {
        const heal = pv ? Math.round(pv.heal || 0) : 0;
        return `消耗 <span class="hl">${cost}</span>。恢复目标塔 <span class="hl">${heal}</span> 点生命${pv && pv.decrypt ? '并解除加密' : ''}。`;
      }
      return '';
    }
    showConfirmForPending() {
      const p = this.pending; if (!p) return;
      const def = p.kind === 'tower' ? C.TOWER_TYPES[p.type] : C.ITEM_TYPES[p.itemId];
      const title = (p.kind === 'tower' ? '确认部署 · ' : '确认投放 · ') + def.name;
      this.ui.showConfirmBar({ icon: def.icon, title: title, desc: this.pendingDescHTML(), confirmLabel: p.kind === 'tower' ? '确认部署' : '确认投放', cancelLabel: '取消', rotate: p.kind === 'tower' && p.type === 'interceptor', valid: true });
    }
    updateConfirmDesc() { if (this.pending) this.ui.setConfirmDesc(this.pendingDescHTML()); }
    rotatePendingFacing(dir) {
      const p = this.pending; if (!p || p.kind !== 'tower' || p.type !== 'interceptor') return;
      p.facing += dir * PI / 12; this.updatePendingPreview(); this.updateConfirmDesc(); this.audio.play('uiHover');
    }
    updateFacingFromPointer(x, y) {
      const p = this.pending; if (!p || p.kind !== 'tower' || p.type !== 'interceptor') return;
      const c = p.cell; const baseY = CG.gridY(c.type) + 0.25;
      const gp = this.renderer.groundPoint(x, y, baseY); if (!gp) return;
      const wp = CG.gridToWorld(c.x, c.z, this.engine.state.W, this.engine.state.H);
      const dx = (gp.x - wp.x) / CELL, dz = (gp.z - wp.z) / CELL;
      if (dx * dx + dz * dz < 0.02) return;
      const nf = Math.atan2(dz, dx);
      if (Math.abs(nf - p.facing) > 0.006) { p.facing = nf; this.updatePendingPreview(); this.updateConfirmDesc(); }
    }
    confirmPending() {
      const p = this.pending; if (!p || this.uiModalOpen || this.reportOpen) return;
      if (p.kind === 'tower') {
        const res = this.engine.deployTower(p.type, p.key, { facing: p.facing });
        if (res.ok) {
          const def = C.TOWER_TYPES[p.type];
          this.cancelPlacement(false); this.select({ kind: 'tower', id: res.tower.id });
          this.audio.play('deploy');
          this.ui.toast('已部署 ' + def.name + (p.cell.type === 'node' ? '：' + (p.cell.nodeName || '节点') + ' 已隔离' : '') + '。', 'good', 2400);
        } else this.toastError(res.reason);
      } else if (p.kind === 'item') {
        const itemId = p.itemId;
        const res = this.engine.applyItem(itemId, p.target);
        if (res.ok) {
          this.cancelPlacement(false);
          const snd = itemId === 'emergency_isolator' ? 'itemIsolator' : (itemId === 'protocol_downgrade' ? 'itemDowngrade' : 'itemBackup');
          this.audio.play(snd);
          const nm = C.ITEM_TYPES[itemId].name;
          this.ui.toast('已投放「' + nm + '」。', 'good', 2300);
        } else this.toastError(res.reason);
      }
    }
    toastError(msg) {
      if (!msg) msg = '无法执行该操作';
      this.ui.toast(msg, 'error', 3600); this.audio.play('uiError');
    }
    cancelPlacement(sound) {
      if (this.drag) { this.ui.setCardDragging(this.drag.type, false); this.drag = null; }
      this.pending = null; this.itemMode = null; this.stickyPlacement = null;
      if (this.ui) { this.ui.hideConfirmBar(); this.ui.hideHint(); this.ui.setCardActiveMode(null, false); this.ui.branchChoice = null; }
      if (this.renderer) { this.renderer.clearPreview(); this.renderer.clearRoutePreview(); }
      this.routePreview = null; this.previewOnlyRoutes = false;
      if (sound) this.audio.play('uiCancel');
    }
    cancelCurrent() {
      if (this.drag) { this.cancelPlacement(true); return; }
      if (this.pending || this.itemMode || this.stickyPlacement) { this.cancelPlacement(true); return; }
      if (this.selection) { this.clearSelection(); return; }
    }
    startItemMode(itemId) {
      if ((this.mode !== 'battle' && this.mode !== 'demo' && this.mode !== 'export') || this.uiModalOpen || this.pauseOpen || this.reportOpen) return;
      const def = C.ITEM_TYPES[itemId], s = this.engine.state;
      const cd = this.engine.getItemCooldown(itemId);
      if (cd > 0.001) { this.toastError(def.name + ' 冷却中（剩余 ' + cd.toFixed(1) + ' 秒）'); return; }
      const res = def.resource === 'intel' ? s.resources.intel : s.resources.compute;
      if (res < def.cost) { this.toastError((def.resource === 'intel' ? '情报' : '算力') + '不足（需要 ' + def.cost + '）'); return; }
      this.cancelPlacement(false);
      this.itemMode = { itemId: itemId };
      this.ui.setCardActiveMode(itemId, true);
      const hint = itemId === 'emergency_isolator' ? '应急隔离器：移动到交换节点预览隔离路线，点击进入确认' : (itemId === 'protocol_downgrade' ? '协议降级：移动到链路区域预览影响范围与路线，点击进入确认' : '备份还原：点击一座受损或被加密的塔');
      this.ui.showHint(hint, false);
      this.audio.play('uiClick');
      if (this.pointer.targetCanvas) this.updateItemPreview(this.pointer.x, this.pointer.y);
    }
    getItemTargetAt(itemId, x, y) {
      if (itemId === 'backup_restore') {
        const pick = this.renderer.pickAt(x, y);
        if (pick && pick.kind === 'tower') return pick.id;
        if (pick && pick.kind === 'cell') { const tw = this.engine.towerAt(pick.key); return tw ? tw.id : null; }
        return null;
      }
      return this.renderer.pickCellAt(x, y);
    }
    updateItemPreview(x, y) {
      if (!this.itemMode) return;
      const itemId = this.itemMode.itemId;
      const target = this.getItemTargetAt(itemId, x, y);
      if (target == null) {
        this.renderer.clearPreview(); this.renderer.clearRoutePreview(); this.routePreview = null;
        return;
      }
      const pv = this.engine.previewItem(itemId, target);
      const spec = this.makeItemSpec(itemId, target, pv);
      this.renderer.setPreview(spec); this.previewTarget = target; this.previewPV = pv; this.previewItem = itemId;
      if (pv.evalRes) { this.routePreview = pv.evalRes; this.renderer.setRoutePreview(pv.evalRes); } else { this.routePreview = null; this.renderer.clearRoutePreview(); }
      const def = C.ITEM_TYPES[itemId];
      if (pv.ok) {
        let detail = '';
        if (itemId === 'protocol_downgrade') detail = '影响 ' + pv.cells.length + ' 格链路 · ' + this.stripTags(this.routeChangesText(pv.evalRes));
        else if (itemId === 'emergency_isolator') detail = this.stripTags(this.routeChangesText(pv.evalRes));
        else detail = '恢复 ' + Math.round(pv.heal) + ' 生命' + (pv.decrypt ? ' + 解除加密' : '');
        this.ui.showHint('预览：' + def.name + ' → ' + (itemId === 'backup_restore' && pv.tower ? C.TOWER_TYPES[pv.tower.type].name : '目标位置') + ' · ' + detail + ' · 点击进入确认', false);
      } else {
        this.ui.showHint('不可投放：' + pv.reason, true);
      }
    }
    stripTags(html) { return String(html).replace(/<[^>]+>/g, ''); }
    handleItemClick(x, y) {
      if (!this.itemMode) return;
      const itemId = this.itemMode.itemId;
      const target = this.getItemTargetAt(itemId, x, y);
      if (target == null) { this.toastError(itemId === 'backup_restore' ? '请点击一座存活的塔' : '请点击有效的投放位置'); return; }
      const pv = this.engine.previewItem(itemId, target);
      const spec = this.makeItemSpec(itemId, target, pv);
      this.renderer.setPreview(spec); this.routePreview = pv.evalRes || null; if (pv.evalRes) this.renderer.setRoutePreview(pv.evalRes);
      if (!pv.ok) { this.toastError(pv.reason); return; }
      this.pending = { kind: 'item', itemId: itemId, target: target, pv: pv };
      this.itemMode = null;
      this.updatePendingPreview(); this.showConfirmForPending(); this.ui.hideHint(); this.ui.setCardActiveMode(itemId, true);
      this.audio.play('uiClick');
    }
    demoClickItemTargetAtCursor(x, y) { if (this.itemMode) this.handleItemClick(x, y); }

    onCardPointerDown(ev, card) {
      if (this.mode !== 'battle' || this.uiModalOpen || this.pauseOpen || this.reportOpen || this.briefingOpen) return;
      this.audio.unlock();
      const kind = card.dataset.cardKind, type = card.dataset.card, s = this.engine.state;
      if (kind === 'item') { this.startItemMode(type); return; }
      const def = C.TOWER_TYPES[type];
      if (s.resources.compute < def.costC) { this.toastError('算力不足（需要 ' + def.costC + '）'); return; }
      this.cancelPlacement(false);
      this.drag = { type: type, kind: 'tower', cardEl: card, startX: ev.clientX, startY: ev.clientY, moved: false, demo: false };
      this.audio.play('uiClick');
    }
    demoBeginCardDrag(type) {
      this.cancelPlacement(false);
      const card = document.querySelector('.tcard[data-card="' + type + '"]');
      this.drag = { type: type, kind: 'tower', cardEl: card, startX: 0, startY: 0, moved: true, demo: true };
      this.ui.setCardDragging(type, true); this.ui.setCardActiveMode(type, true);
      this.ui.showHint('拖动网闸到交换节点 · 预览改道路线', false);
      this.audio.play('uiClick');
    }
    demoUpdateDragAtCursor(x, y) {
      if (!this.drag) return;
      const cell = this.renderer.pickCellAt(x, y);
      this.updateTowerPlacementPreview(this.drag.type, cell, 'drag');
    }
    demoDropCardAtCursor(x, y) {
      if (!this.drag) return;
      const d = this.drag; this.drag = null; this.ui.setCardDragging(d.type, false);
      const cell = this.renderer.pickCellAt(x, y);
      if (!cell) { this.cancelPlacement(false); return; }
      const chk = this.engine.canPlaceTower(d.type, cell);
      if (!chk.ok) { this.cancelPlacement(false); this.toastError(chk.reason); return; }
      this.startPendingTower(d.type, cell);
    }
    demoClickCanvasAtCursor(x, y) { this.handleCanvasSelect(x, y); }
    handleCanvasSelect(x, y) {
      const pick = this.renderer.pickAt(x, y);
      if (!pick) { this.clearSelection(); return; }
      this.select(pick); this.audio.play('uiClick');
    }
    select(sel) {
      this.selection = sel || null; this.renderer.setSelected(this.selection);
      if (this.ui) { this.ui.selSig = ''; this.ui.branchChoice = null; }
    }
    clearSelection() { this.select(null); }
    updateHover(x, y) {
      if (this.mode !== 'battle' || this.uiModalOpen || this.pauseOpen || this.briefingOpen || this.reportOpen || this.codexOpen) { this.hover = null; return; }
      if (this.drag || this.stickyPlacement || this.itemMode || this.pending) { this.hover = null; return; }
      this.hover = this.renderer.pickAt(x, y);
    }

    /* ============================ tower actions ============================ */
    upgradeTower(id, branchId) {
      const res = this.engine.upgradeTower(id, branchId);
      if (res.ok) {
        this.ui.branchChoice = null; this.ui.selSig = ''; this.select({ kind: 'tower', id: id });
        this.audio.play('upgrade'); this.ui.toast('升级完成：' + C.TOWER_TYPES[res.tower.type].name + ' 2 级' + (res.branch ? ' · ' + res.branch.name : ''), 'good', 2400);
      } else this.toastError(res.reason);
    }
    useSkill(id) {
      const t = this.engine.state.towers.get(id); if (!t) return;
      const res = this.engine.useTowerSkill(id);
      if (res.ok) {
        this.audio.play(t.type === 'repair' ? 'skillRepair' : 'skillHoney');
        this.ui.selSig = '';
      } else this.toastError(res.reason);
    }
    sellTower(id) {
      const t = this.engine.state.towers.get(id); if (!t) return;
      const res = this.engine.sellTower(id);
      if (res.ok) {
        this.audio.play('sell'); this.ui.toast('已撤下' + C.TOWER_TYPES[t.type].name + '，返还 ' + res.refund + ' 算力。', 'info', 2200);
        if (this.selection && this.selection.kind === 'tower' && this.selection.id === id) this.clearSelection();
        this.ui.selSig = '';
      } else this.toastError(res.reason);
    }
    demoUseSkillByType(type) {
      let found = null;
      for (const t of this.engine.state.towers.values()) if (t.alive && t.type === type) { found = t; break; }
      if (found) this.useSkill(found.id);
    }
    demoBreakIsolatedNode(key) {
      const dev = this.engine.getNodeDevice(key); if (!dev) return;
      let src = null;
      for (const e of this.engine.state.enemies.values()) if (!e.dead && e.kind === 'flood') { src = e; break; }
      if (dev.kind === 'tower') this.engine.damageTower(dev.tower, 99999, src, {});
      else if (dev.kind === 'isolator') this.engine.damageIsolator(dev.isolator, 99999, src, {});
    }
    demoTriggerBossPhase(phase) {
      const boss = this.engine.getActiveBoss(); if (!boss) return;
      if (boss.kind === 'boss_zheying' && phase >= 2) boss.hp = Math.min(boss.hp, Math.round(boss.maxHp * 0.392));
      this.engine.setBossPhase(boss, phase, { force: true });
      if (boss.kind === 'boss_zheying' && phase >= 2) boss.nextLockAt = this.engine.state.simTime + 0.55;
    }

    /* ============================ input binding ============================ */
    bindInput() {
      const canvas = this.renderer.canvas;
      canvas.addEventListener('contextmenu', (ev) => ev.preventDefault());
      canvas.addEventListener('auxclick', (ev) => ev.preventDefault());
      canvas.addEventListener('wheel', (ev) => {
        if (this.mode !== 'battle' || this.uiModalOpen || this.codexOpen) return;
        ev.preventDefault(); this.renderer.zoomBy(ev.deltaY);
      }, { passive: false });
      canvas.addEventListener('pointerdown', (ev) => {
        this.audio.unlock();
        if (this.mode !== 'battle' || this.uiModalOpen || this.pauseOpen || this.briefingOpen || this.reportOpen || this.codexOpen) return;
        if (ev.button === 1) {
          ev.preventDefault(); this.camDrag = { mode: ev.shiftKey ? 'pan' : 'orbit', x: ev.clientX, y: ev.clientY }; try { canvas.setPointerCapture(ev.pointerId); } catch (e) {}
          return;
        }
        if (ev.button === 2) { ev.preventDefault(); this.cancelCurrent(); return; }
        if (ev.button === 0) { ev.preventDefault(); this.handleCanvasLeftDown(ev); }
      });
      canvas.addEventListener('pointerleave', () => { this.hover = null; this.pointer.targetCanvas = false; });
      window.addEventListener('pointermove', (ev) => this.onPointerMove(ev));
      window.addEventListener('pointerup', (ev) => this.onPointerUp(ev));
      window.addEventListener('pointercancel', () => { this.camDrag = null; if (this.drag) this.cancelPlacement(false); });
      window.addEventListener('blur', () => { this.camDrag = null; });
      window.addEventListener('resize', () => { this.renderer.resize(); if (this.exportMode) { /* frame will resize renderer */ } });
      window.addEventListener('keydown', (ev) => this.onKeyDown(ev));
      document.addEventListener('click', () => this.audio.unlock(), { capture: true, once: true });
      document.addEventListener('pointerdown', () => this.audio.unlock(), { capture: true, once: true });
    }
    onPointerMove(ev) {
      const x = ev.clientX, y = ev.clientY;
      this.pointer.x = x; this.pointer.y = y;
      const overCanvas = ev.target === this.renderer.canvas;
      this.pointer.targetCanvas = overCanvas;
      if (this.camDrag && this.mode === 'battle') {
        const dx = x - this.camDrag.x, dy = y - this.camDrag.y; this.camDrag.x = x; this.camDrag.y = y;
        if (this.camDrag.mode === 'orbit') this.renderer.orbitBy(dx, dy); else this.renderer.panBy(dx, dy);
        return;
      }
      if (this.mode !== 'battle' || this.uiModalOpen || this.pauseOpen || this.briefingOpen || this.reportOpen || this.codexOpen) return;
      if (this.drag) {
        if (!this.drag.moved) {
          if (Math.hypot(x - this.drag.startX, y - this.drag.startY) > 6) {
            this.drag.moved = true; this.ui.setCardDragging(this.drag.type, true); this.ui.setCardActiveMode(this.drag.type, true);
            this.clearSelection();
          }
        }
        if (this.drag.moved) this.demoUpdateDragAtCursor(x, y);
        return;
      }
      if (this.stickyPlacement && overCanvas) {
        const cell = this.renderer.pickCellAt(x, y);
        this.updateTowerPlacementPreview(this.stickyPlacement.type, cell, 'sticky');
        return;
      }
      if (this.itemMode) { this.updateItemPreview(x, y); return; }
      if (this.pending && this.pending.kind === 'tower' && this.pending.type === 'interceptor' && overCanvas) {
        this.updateFacingFromPointer(x, y); return;
      }
      if (overCanvas) {
        const now = performance.now();
        if (now - this._lastHoverT > 45) { this._lastHoverT = now; this.updateHover(x, y); }
      } else this.hover = null;
    }
    onPointerUp(ev) {
      if (this.camDrag) { this.camDrag = null; try { this.renderer.canvas.releasePointerCapture(ev.pointerId); } catch (e) {} }
      if (this.drag) this.finishDrag(ev.clientX, ev.clientY);
    }
    finishDrag(x, y) {
      const d = this.drag; if (!d) return;
      this.drag = null; this.ui.setCardDragging(d.type, false);
      if (!d.moved) { // click => sticky placement mode
        this.startStickyPlacement(d.type); return;
      }
      const cell = this.renderer.pickCellAt(x, y);
      if (!cell) { this.clearPlacementVisualsOnly(); return; }
      const chk = this.engine.canPlaceTower(d.type, cell);
      if (!chk.ok) { this.clearPlacementVisualsOnly(); this.toastError(chk.reason); return; }
      this.startPendingTower(d.type, cell);
    }
    clearPlacementVisualsOnly() {
      this.renderer.clearPreview(); this.renderer.clearRoutePreview(); this.routePreview = null;
      this.ui.hideHint(); this.ui.setCardActiveMode(null, false);
    }
    startStickyPlacement(type) {
      if (this.mode !== 'battle' || this.uiModalOpen) return;
      if (this.stickyPlacement && this.stickyPlacement.type === type) { this.cancelPlacement(true); return; }
      const def = C.TOWER_TYPES[type], s = this.engine.state;
      if (s.resources.compute < def.costC) { this.toastError('算力不足（需要 ' + def.costC + '）'); return; }
      this.cancelPlacement(false);
      this.stickyPlacement = { type: type };
      this.ui.setCardActiveMode(type, true);
      this.ui.showHint('部署 ' + def.name + '：移动到' + def.placementLabel + ' · 点击进入确认 · 右键 / Esc 取消', false);
      this.audio.play('uiClick');
      if (this.pointer.targetCanvas) { const cell = this.renderer.pickCellAt(this.pointer.x, this.pointer.y); this.updateTowerPlacementPreview(type, cell, 'sticky'); }
    }
    handleCanvasLeftDown(ev) {
      const x = ev.clientX, y = ev.clientY;
      if (this.pending) {
        if (this.pending.kind === 'tower' && this.pending.type === 'interceptor') this.updateFacingFromPointer(x, y);
        this.confirmPending(); return;
      }
      if (this.stickyPlacement) {
        const cell = this.renderer.pickCellAt(x, y);
        if (!cell) { this.toastError('请选择可部署的地块'); return; }
        const chk = this.engine.canPlaceTower(this.stickyPlacement.type, cell);
        if (chk.ok) { this.startPendingTower(this.stickyPlacement.type, cell); }
        else { this.updateTowerPlacementPreview(this.stickyPlacement.type, cell, 'sticky'); this.toastError(chk.reason); }
        return;
      }
      if (this.itemMode) { this.handleItemClick(x, y); return; }
      this.handleCanvasSelect(x, y);
    }
    onKeyDown(ev) {
      const key = ev.key;
      if (key === 'Tab') ev.preventDefault();
      // codex / modal handling
      if (this.codexOpen) { if (key === 'Escape') { ev.preventDefault(); this.ui.closeCodex(); } return; }
      if (this.mode === 'demo') { if (key === 'Escape') { ev.preventDefault(); this.exitDemo(); } return; }
      if (this.mode !== 'battle') return;
      if (this.briefingOpen) { if (key === 'Enter' || key === ' ') { ev.preventDefault(); this.startFromBriefing(); } else if (key === 'Escape') { this.startFromBriefing(); } return; }
      if (this.reportOpen) { if (key === 'Enter') { ev.preventDefault(); this.retryMap(); } else if (key === 'Escape') { this.enterMenu(false); } return; }
      if (this.pauseOpen) {
        if (key === 'Escape' || key === ' ' || key === 'p' || key === 'P' || key === 'Enter') { ev.preventDefault(); this.resumeGame(); }
        else if (key === 'r' || key === 'R') this.retryMap(); else if (key === 'm' || key === 'M') this.toggleMute();
        return;
      }
      if (key === 'Escape') {
        ev.preventDefault();
        if (this.drag || this.pending || this.itemMode || this.stickyPlacement || this.selection) this.cancelCurrent();
        else this.openPauseMenu();
        return;
      }
      if (key === ' ') { ev.preventDefault(); this.pauseGame(); return; }
      if (key === 'p' || key === 'P') { ev.preventDefault(); this.pauseGame(); return; }
      if (key === 'Enter') { ev.preventDefault(); this.confirmPending(); return; }
      if (key === 'q' || key === 'Q') { this.rotatePendingFacing(-1); return; }
      if (key === 'e' || key === 'E') { this.rotatePendingFacing(1); return; }
      if (key === 'r' || key === 'R') { this.renderer.resetCamera(); return; }
      if (key === 'm' || key === 'M') { this.toggleMute(); return; }
      if (/^[1-6]$/.test(key)) { const type = C.TOWER_ORDER[+key - 1]; if (type) this.startStickyPlacement(type); return; }
      if (key === 'z' || key === 'Z') { this.startItemMode(C.ITEM_ORDER[0]); return; }
      if (key === 'x' || key === 'X') { this.startItemMode(C.ITEM_ORDER[1]); return; }
      if (key === 'c' || key === 'C') { this.startItemMode(C.ITEM_ORDER[2]); return; }
    }

    /* ============================ demos ============================ */
    startDemo(runId) {
      this.audio.unlock();
      const demo = C.DEMOS.find((d) => d.id === runId); if (!demo) return;
      this.ui.closeCodex(true);
      this.ui.hideModal(); this.cancelPlacement(false); this.clearSelection();
      let runner;
      try { runner = new CG.DemoRunner(this, runId); } catch (e) { console.error(e); this.ui.toast('演示加载失败：' + e.message, 'error'); return; }
      this.demoRunner = runner; this.engine = runner.engine; this.activeMapId = runner.demo.mapId;
      this.mode = 'demo'; this.exportMode = false; this.uiModalOpen = false; this.pauseOpen = false; this.briefingOpen = false; this.reportOpen = false; this.pendingReportAt = 0;
      this.renderer.setBattle(runner.engine, { forceMap: true });
      this.ui.resetBattleUI(runner.engine);
      this.ui.startDemoUI(runner.demo);
      this.audio.setTheme(runner.demo.mapId); this.audio.play('demoStart');
      this.lastAudioSeq = runner.engine.eventSeq;
      runner.runDueActions(0);
      runner.prepareView(0);
      this.renderer.sync(runner.engine, { realDt: 0 });
      this.ui.updateBattle(runner.engine, this);
      this.lastTs = performance.now();
    }
    exitDemo() {
      if (this.mode !== 'demo') return;
      this.ui.stopDemoUI(); this.demoRunner = null; this.enterMenu(false);
      this.audio.setTheme('menu'); this.audio.play('uiClose');
    }

    /* ============================ audio / report events ============================ */
    consumeAudioEvents(silent) {
      const eng = this.engine; if (!eng) return;
      const evs = eng.events;
      for (const ev of evs) {
        if (ev.seq <= this.lastAudioSeq) continue;
        this.lastAudioSeq = ev.seq;
        if (ev.type === 'battleEnd') {
          if (this.mode === 'battle' && !this.exportMode) {
            this.lastStats = eng.getStatsForReport();
            this.pendingReportAt = performance.now() + 700;
            this.audio.play(ev.result === 'won' ? 'victory' : 'defeat');
          }
          continue;
        }
        if (ev.type === 'enemySpawn' && this.mode === 'battle' && !this.exportMode) {
          const edef = C.ENEMY_TYPES[ev.kind];
          if (edef && !edef.boss) {
            if (!this.seenEnemyKinds) this.seenEnemyKinds = new Set();
            if (!this.seenEnemyKinds.has(ev.kind)) {
              this.seenEnemyKinds.add(ev.kind);
              if (this.ui && this.ui.showThreatIntro) this.ui.showThreatIntro(edef);
              if (!silent) this.audio.play('threat', { minGap: 0.2 });
            }
          }
        }
        if (silent || this.exportMode) continue;
        this.playEventAudio(ev);
      }
    }
    playEventAudio(ev) {
      const a = this.audio;
      switch (ev.type) {
        case 'towerDeploy': a.play('deploy'); break;
        case 'towerUpgrade': a.play('upgrade'); break;
        case 'towerDestroy': a.play('towerDestroy'); break;
        case 'towerSell': a.play('sell'); break;
        case 'towerShoot':
          if (ev.style === 'pierce') a.play('pierce'); else if (ev.style === 'suppress') a.play('suppress'); else if (ev.style === 'sandbox') a.play('sandbox'); else if (ev.style === 'interceptor') a.play('interceptor'); else a.play('firewall');
          break;
        case 'towerHeal': a.play('heal'); break;
        case 'towerHit': a.play('towerHit'); break;
        case 'towerShield': a.play('shield'); break;
        case 'towerEncrypted': a.play('encrypt'); break;
        case 'towerDecrypted': a.play('decrypt'); break;
        case 'skill': a.play(ev.kind === 'repair' ? 'skillRepair' : 'skillHoney'); break;
        case 'itemApplied': a.play(ev.itemId === 'emergency_isolator' ? 'itemIsolator' : (ev.itemId === 'protocol_downgrade' ? 'itemDowngrade' : 'itemBackup')); break;
        case 'itemExpire': a.play('itemExpire'); break;
        case 'nodeIsolated': a.play('nodeIsolate'); break;
        case 'nodeCooldown': a.play('nodeRelease'); break;
        case 'isolatorRemove': if (ev.reason === 'destroyed') a.play('towerDestroy'); else a.play('itemExpire'); break;
        case 'enemyAttack': a.play(ev.kind === 'node' ? 'floodAssault' : 'enemyMelee'); break;
        case 'enemyRanged': a.play('ransom'); break;
        case 'enemyHit': a.play('enemyHit'); break;
        case 'enemyDeath': a.play(ev.boss ? 'bossDeath' : 'enemyDeath'); break;
        case 'enemySpawn': a.play('enemySpawn'); break;
        case 'enemyLeak': a.play('leak'); break;
        case 'reveal': a.play('reveal'); break;
        case 'clone': a.play('clone'); break;
        case 'payload': a.play('payload'); break;
        case 'routeChange': a.play('routeChange'); break;
        case 'waveStart': a.play('waveStart'); this.onWaveStartEvent(ev); break;
        case 'waveClear': a.play('waveClear'); break;
        case 'bossPhase': a.play('bossPhase'); if (this.mode !== 'demo') this.ui.showSystemBanner('BOSS PHASE SHIFT', ev.name + ' · ' + ev.phaseName, ''); break;
        case 'bossSummon': a.play('bossSummon'); break;
        case 'bossStrike': a.play('bossStrike'); break;
        case 'bossBlockAppear': a.play(ev.kind === 'blackhole' ? 'blackhole' : 'ringLock'); break;
        case 'routeStorm': a.play('routeStorm'); break;
        case 'telegraph': a.play('telegraph'); break;
        case 'enemyShield': a.play('shield', { minGap: 0.08 }); break;
        case 'enemyShieldBreak': a.play('shield', { minGap: 0.08 }); break;
        case 'enemyLured': a.play('uiHover', { minGap: 0.15 }); break;
        case 'floodAssault': a.play('floodAssault'); break;
        default: break;
      }
    }
    onWaveStartEvent(ev) {
      const wave = ev.wave || (this.engine && this.engine.state.mapDef.waves[ev.waveIndex]);
      if (!wave) return;
      if (wave.boss) {
        const bossGrp = (wave.groups || []).find((g) => C.ENEMY_TYPES[g.type] && C.ENEMY_TYPES[g.type].boss);
        const name = bossGrp ? C.ENEMY_TYPES[bossGrp.type].name : '未知';
        this.ui.showSystemBanner('BOSS SIGNAL DETECTED // 最终威胁', 'Boss「' + name + '」降临', '');
      } else if (wave.floodPeak) {
        this.ui.showSystemBanner('MASSIVE TRAFFIC SURGE // 流量激增', '三线洪峰 · 同时来袭', 'gold');
      } else {
        this.ui.toast('第 ' + (ev.waveIndex + 1) + ' 波「' + wave.title + '」开始', 'warn', 2200);
      }
    }
    checkPendingReport() {
      if (!this.pendingReportAt || this.reportOpen || this.mode !== 'battle' || this.exportMode) return;
      if (performance.now() >= this.pendingReportAt) {
        this.pendingReportAt = 0; this.reportOpen = true; this.uiModalOpen = true;
        if (this.engine) this.lastStats = this.engine.getStatsForReport();
        this.cancelPlacement(false); this.clearSelection();
        this.ui.showReport(this.lastStats);
        this.audio.play('uiOpen');
      }
    }

    /* ============================ main loop ============================ */
    loop(ts) {
      requestAnimationFrame((t) => this.loop(t));
      if (!this.lastTs) this.lastTs = ts;
      let dt = (ts - this.lastTs) / 1000; this.lastTs = ts;
      if (!(dt > 0)) dt = 0.016; dt = Math.min(dt, 0.06);
      if (this.mode === 'menu') {
        this.renderer.update(dt);
        if (this.codexPreview && this.codexPreview.visible) this.codexPreview.render(dt);
        this.renderer.render();
        return;
      }
      if (this.mode === 'battle') {
        this.checkPendingReport();
        const busy = this.uiModalOpen || this.briefingOpen || this.pauseOpen || this.codexOpen || this.reportOpen;
        const s = this.engine.state;
        if (!busy && !s.paused && (s.phase === 'prep' || s.phase === 'wave')) {
          this.acc += dt * s.speed;
          let steps = 0;
          while (this.acc >= FIXED && steps < 18) { this.engine.update(FIXED); this.acc -= FIXED; steps++; }
          if (steps >= 18) this.acc = 0;
        }
        this.consumeAudioEvents();
        this.renderer.sync(this.engine, { realDt: busy ? 0 : dt });
        this.ui.updateBattle(this.engine, this);
        this.renderer.render();
        if (this.codexPreview && this.codexPreview.visible && this.codexOpen) this.codexPreview.render(dt);
        return;
      }
      if (this.mode === 'demo') {
        const r = this.demoRunner;
        if (r) {
          if (!r.ended) {
            r.time = Math.min(r.duration, r.time + dt);
            const targetTick = Math.floor(r.time * 60 + 1e-6);
            r.stepTicksTo(targetTick);
            r.prepareView(r.time);
            if (r.time >= r.duration - 1e-6) {
              r.ended = true;
              this.ui.toast('演示结束 · 点击右上角「退出演示」返回关卡选择', 'info', 600000);
            }
          }
          this.consumeAudioEvents();
          this.renderer.sync(r.engine, { realDt: dt });
          this.ui.updateBattle(r.engine, this);
          this.renderer.render();
        }
        return;
      }
      // export mode: no automatic updates
    }

    /* ============================ videoExport API ============================ */
    startExportRunner(runId) {
      this.cancelPlacement(false); this.clearSelection();
      let runner;
      runner = new CG.DemoRunner(this, runId);
      this.demoRunner = runner; this.engine = runner.engine; this.activeMapId = runner.demo.mapId;
      this.uiModalOpen = false; this.pauseOpen = false; this.briefingOpen = false; this.reportOpen = false; this.pendingReportAt = 0;
      this.renderer.resize();
      this.renderer.setBattle(runner.engine, { forceMap: true });
      this.ui.resetBattleUI(runner.engine);
      this.ui.startDemoUI(runner.demo);
      this.lastAudioSeq = runner.engine.eventSeq;
      runner.exportMode = true;
      runner._executed.clear();
      runner.tick = 0; runner.time = 0; runner.ended = false;
      runner.prepareView(0);
      this.renderer.sync(runner.engine, { realDt: 0 });
      this.ui.updateBattle(runner.engine, this);
      this.renderer.render();
      return runner;
    }
    initVideoExport() {
      const self = this;
      window.videoExport = {
        runs: C.DEMOS.map((d) => d.id),
        begin: async function (runId, opts) {
          opts = opts || {};
          if (!C.DEMOS.some((d) => d.id === runId)) throw new Error('未知演示: ' + runId);
          let fps = Number(opts.fps);
          if (!(fps > 0)) fps = 30;
          fps = Math.max(1, Math.min(120, fps));
          self.ui.closeCodex(true); self.ui.hideModal(); self.cancelPlacement(false); self.clearSelection();
          self.exportMode = true; self.mode = 'export';
          const appEl = document.getElementById('app'); appEl.classList.add('export-mode');
          self.audio.exportSilence = true;
          self.audio.stopTheme();
          const runner = self.startExportRunner(runId);
          const frames = Math.floor(runner.duration * fps + 1e-6) + 1;
          self.video = { runId: runId, fps: fps, frames: frames, duration: runner.duration, frameIndex: -1, active: true, w: window.innerWidth, h: window.innerHeight };
          return { frames: frames };
        },
        frame: async function (i) {
          if (!self.video || !self.video.active) throw new Error('videoExport.begin 尚未调用');
          i = Number(i);
          if (!(i >= 0)) i = 0;
          if (i >= self.video.frames) i = self.video.frames - 1;
          const fps = self.video.fps;
          if (self.renderer && (self.video.w !== window.innerWidth || self.video.h !== window.innerHeight)) {
            self.video.w = window.innerWidth; self.video.h = window.innerHeight;
            self.renderer.resize();
          }
          const t = i / fps;
          const targetTick = Math.floor(t * 60 + 1e-6);
          if (!self.demoRunner || targetTick < self.demoRunner.tick) self.startExportRunner(self.video.runId);
          const runner = self.demoRunner;
          runner.advanceToTime(t);
          self.renderer.sync(runner.engine, { realDt: 0 });
          self.ui.updateBattle(runner.engine, self);
          runner.prepareView(t);
          self.ui.updateBattle(runner.engine, self);
          self.renderer.render();
          self.video.frameIndex = i;
          // Two rAFs: the first lets the browser present this frame, the second confirms paint completed.
          await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
          return { frame: i, time: t };
        },
        end: function () {
          if (!self.video) return;
          self.video.active = false; self.video = null;
          self.exportMode = false;
          if (self.audio) self.audio.exportSilence = false;
          const appEl = document.getElementById('app'); appEl.classList.remove('export-mode');
          self.ui.stopDemoUI();
          self.demoRunner = null; self.engine = null;
          self.mode = 'menu'; self.lastTs = performance.now();
          self.enterMenu(false);
        }
      };
    }

    /* ============================ export init helpers ============================ */
  }

  window.addEventListener('DOMContentLoaded', () => {
    try { window.__app = new App(); }
    catch (e) {
      window.__bootError = e && e.stack ? e.stack : String(e);
      console.error(e);
      const root = document.getElementById('uiRoot');
      if (root) root.innerHTML = '<div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:#fff;background:#06101f;font-size:18px;padding:30px;text-align:center">初始化失败：' + (e && e.message ? e.message : e) + '</div>';
    }
  });
})(typeof window !== 'undefined' ? window : globalThis);
