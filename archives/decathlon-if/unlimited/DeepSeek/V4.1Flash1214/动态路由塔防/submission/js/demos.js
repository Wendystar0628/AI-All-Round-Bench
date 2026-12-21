/* 三段实战演示：在游戏逻辑上实时演出的脚本化局面与镜头/光标/字幕 */
(function (global) {
  'use strict';
  const CG = global.CG || (global.CG = {});
  const C = CG.CONFIG, WORLD = CG.WORLD, FIXED = 1 / 60;
  const PI = Math.PI, CELL = WORLD.CELL;

  function easeInOut(t) { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); }
  function wpz(gx, gz, W, H) { return CG.gridToWorld(gx, gz, W, H); }

  class DemoRunner {
    constructor(app, runId) {
      this.app = app;
      this.demo = C.DEMOS.find((d) => d.id === runId);
      if (!this.demo) throw new Error('未知演示: ' + runId);
      this.runId = runId; this.duration = this.demo.duration;
      this.mapDef = C.getMap(this.demo.mapId);
      this.engine = new CG.GameEngine(this.mapDef, { isDemo: true, waveIndex: this.waveIndexForDemo(), prepTime: 0, demoId: runId });
      this.s = this.engine.state;
      this.tick = 0; this.time = 0; this.ended = false; this.exportMode = false;
      this.downState = false; this._executed = new Set(); this._actions = [];
      this._ripPrev = false;
      this.cameraKeys = []; this.cursorKeys = []; this.downEvents = [];
      this.setupScenario();
      this.runId === 'demo-1' ? this.setupDemo1() : (this.runId === 'demo-2' ? this.setupDemo2() : this.setupDemo3());
      this._actions.sort((a, b) => a.t - b.t);
      this._actions.forEach((a, i) => a._i = i);
      this.downEvents.sort((a, b) => a.t - b.t);
      this.cursorKeys.sort((a, b) => a.t - b.t);
      this.cameraKeys.sort((a, b) => a.t - b.t);
      // initial clean logs/events so UI starts clean and renderer ignores setup events
      this.engine.events = []; this.engine.eventSeq = 0; this.engine.state.logs = []; this.engine.logSeq = 0;
      this._introLogs = this.introLogs || [];
      this.introLogs = null;
      this.beginLogs(this._introLogs);
      // 系统横幅（如 Boss 换阶段）按模拟时间确定性显示，保证导出帧与实时演示一致
      this._bannerSeq = 0; this._bannerEvents = []; this._bannerCur = null;
    }
    waveIndexForDemo() { return this.runId === 'demo-1' ? 5 : (this.runId === 'demo-2' ? 9 : 15); }

    beginLogs(lines) {
      const eng = this.engine; eng.state.logs = []; eng.logSeq = 0; eng.events = []; eng.eventSeq = 0;
      for (const l of lines) eng.log(l[0], l[1] || 'info');
      // keep logs visible but do not treat setup logs as new FX events for renderer/audio
      eng.events = []; eng.eventSeq = 0;
    }

    tower(type, key, opts) {
      const r = this.engine.addTowerDirect(type, key, opts || {});
      if (!r.ok) console.warn('[demo] tower failed', type, key, r.reason);
      return r.ok ? r.tower : null;
    }
    towerAt(type) { for (const t of this.s.towers.values()) if (t.type === type) return t; return null; }
    enemies(kind) { return Array.from(this.s.enemies.values()).filter((e) => !e.dead && e.kind === kind); }

    addEnemy(kind, entry, opts) {
      const e = this.engine.spawnEnemy(kind, entry, opts || {});
      if (!e) console.warn('[demo] enemy failed', kind, entry, opts);
      return e;
    }
    scheduleSpawns(list) {
      this.s.scenarioSpawns = list.map((x) => ({ time: x.t, type: x.type, entry: x.entry, opts: x.opts || {} })).sort((a, b) => a.time - b.time);
      this.s.scenarioSpawnIdx = 0;
    }

    setupScenario() {
      const s = this.s;
      s.resources.compute = 480; s.resources.intel = 72;
      s.prepTime = 0; s.waveActive = true; s.phase = 'wave'; s.allSpawned = false;
      s.waveTime = 0; s.scenarioSpawns = []; s.scenarioSpawnIdx = 0;
    }

    /* ================================================================ */
    /* DEMO 1 — 分段取舍                                                 */
    /* ================================================================ */
    setupDemo1() {
      const eng = this.engine, s = this.s, W = this.mapViewW(), H = this.mapViewH();
      s.resources.compute = 390; s.resources.intel = 64;
      // preplaced defenses
      this.tower('firewall', '4,2', { hpRatio: 0.96, initialDelay: 0.4 });
      this.tower('interceptor', '5,3', { level: 2, branch: 'suppress', facing: -2.36, hpRatio: 0.82, initialDelay: 0.3 });
      this.tower('interceptor', '9,3', { level: 1, facing: -2.36, hpRatio: 0.9, initialDelay: 0.5 });
      this.tower('sandbox', '8,6', { level: 1, hpRatio: 0.86, initialDelay: 0.6 });
      this.tower('repair', '2,3', { level: 1, hpRatio: 0.92, initialDelay: 0.5 });
      // A side enemies before west node (will turn around after isolation)
      this.addEnemy('worm', 'A', { placeAt: '2,1', edgeT: 0.58, hpMul: 1.15 });
      this.addEnemy('worm', 'A', { placeAt: '2,1', edgeT: 0.26, hpMul: 1.15 });
      this.addEnemy('worm', 'A', { placeAt: '2,0', edgeT: 0.35, hpMul: 1.1 });
      this.addEnemy('trojan', 'A', { placeAt: '2,0', edgeT: 0.1, hpMul: 1.0 });
      this.addEnemy('worm', 'A', { placeAt: '3,2', edgeT: 0.62, hpMul: 1.15 });
      // B side pressure
      const pk = this.addEnemy('packer', 'B', { placeAt: '10,2', edgeT: 0.35, hpMul: 1.55, shield: 50 });
      this.addEnemy('worm', 'B', { placeAt: '11,2', edgeT: 0.24, hpMul: 1.3 });
      this.addEnemy('worm', 'B', { placeAt: '11,2', edgeT: 0.58, hpMul: 1.3 });
      this.addEnemy('trojan', 'B', { placeAt: '7,3', edgeT: 0.55, hpMul: 1.05 });
      this.scheduleSpawns([
        { t: 5.3, type: 'worm', entry: 'B', opts: { placeAt: '7,5', hpOverride: 150, speedMul: 1.3 } },
        { t: 6.0, type: 'worm', entry: 'B', opts: { placeAt: '7,6', hpOverride: 150, speedMul: 1.3 } },
        { t: 6.7, type: 'worm', entry: 'B', opts: { placeAt: '7,5', hpOverride: 150, speedMul: 1.3 } },
        { t: 5.6, type: 'worm', entry: 'B', opts: { hpMul: 1.3 } }, { t: 6.0, type: 'worm', entry: 'B', opts: { hpMul: 1.3 } },
        { t: 7.05, type: 'worm', entry: 'A', opts: { hpMul: 1.3 } }, { t: 7.7, type: 'worm', entry: 'A', opts: { hpMul: 1.3 } },
        { t: 8.4, type: 'packer', entry: 'B', opts: { hpMul: 1.5, shield: 50 } }, { t: 8.9, type: 'worm', entry: 'B', opts: { hpMul: 1.35 } },
        { t: 9.5, type: 'worm', entry: 'A', opts: { hpMul: 1.35 } }, { t: 10.3, type: 'trojan', entry: 'B', opts: { hpMul: 1.1 } },
        { t: 11.3, type: 'worm', entry: 'A', opts: { hpMul: 1.35 } }, { t: 12.1, type: 'ransomware', entry: 'A', opts: { hpMul: 1.0 } },
        { t: 11.5, type: 'flood', entry: 'A', opts: { hpMul: 1.5, hpOverride: 340, speedMul: 1.35 } },
        { t: 12.9, type: 'worm', entry: 'B', opts: { hpMul: 1.35 } }, { t: 13.7, type: 'ransomware', entry: 'B', opts: { hpMul: 1.0 } },
        { t: 14.6, type: 'worm', entry: 'B', opts: { hpMul: 1.35 } }, { t: 15.3, type: 'worm', entry: 'A', opts: { hpMul: 1.35 } }
      ]);
      this.introLogs = [
        ['实战演示 // 分段取舍 · 分段内网 第 6 波', 'sys'],
        ['流量预报：A 门户网站 与 B 邮件网关 同时承压，办公网段的蠕虫正逼近西边界节点。', 'warn'],
        ['西边界节点当前直通。提示：隔离它会截断该格，请观察预览中的 A 路线。', 'info']
      ];
      // ---------- camera & cursor ----------
      const wide = { gx: 7.0, gz: 5.2, az: -0.30, elev: 0.92, dist: 25.0 };
      this.cameraKeys = [
        { t: 0.0, pose: wide },
        { t: 1.2, pose: { gx: 6.6, gz: 4.9, az: -0.31, elev: 0.92, dist: 24.0 } },
        { t: 2.6, pose: { gx: 3.0, gz: 2.5, az: -0.25, elev: 0.86, dist: 14.4 } },
        { t: 4.6, pose: { gx: 2.8, gz: 2.4, az: -0.22, elev: 0.84, dist: 13.6 } },
        { t: 6.8, pose: { gx: 3.3, gz: 2.4, az: -0.24, elev: 0.86, dist: 14.0 } },
        { t: 7.6, pose: { gx: 5.2, gz: 2.8, az: -0.36, elev: 0.86, dist: 13.6 } },
        { t: 9.6, pose: { gx: 5.3, gz: 2.75, az: -0.36, elev: 0.85, dist: 13.2 } },
        { t: 11.6, pose: { gx: 7.6, gz: 3.9, az: -0.42, elev: 0.86, dist: 15.2 } },
        { t: 14.0, pose: { gx: 7.9, gz: 3.8, az: -0.42, elev: 0.86, dist: 15.0 } },
        { t: 17.0, pose: { gx: 7.6, gz: 4.7, az: -0.34, elev: 0.90, dist: 18.0 } }
      ];
      const cardGateway = (app) => app.uiTarget('.tcard[data-card="gateway"]');
      const confirmOk = (app) => { const el = document.querySelector('#confirmBar [data-cb-ok]'); return el ? app.rectCenter(el) : null; };
      this.cursorKeys = [
        { t: 0.0, target: { xy: [0.56, 0.6] }, tip: '' },
        { t: 1.15, target: { xy: [0.58, 0.58] }, tip: '' },
        { t: 2.05, target: cardGateway, tip: '网闸 · 仅交换节点' },
        { t: 2.55, target: cardGateway, tip: '拖到西边界节点' },
        { t: 4.35, target: { cell: [2, 2], h: 0.55 }, tip: '西边界节点 · 拖放预览' },
        { t: 4.75, target: { cell: [2, 2], h: 0.55 }, tip: '松开：预览改道' },
        { t: 6.45, target: confirmOk, tip: '确认部署' },
        { t: 6.95, target: confirmOk, tip: '已确认隔离' },
        { t: 8.1, target: { cell: [4, 2], h: 0.65 }, tip: '防火墙 · 阻挡并还击' },
        { t: 9.42, target: { cell: [4, 2], h: 0.65 }, tip: '点击查看设备详情' },
        { t: 10.6, target: { cell: [4, 2], h: 0.65 }, tip: '' },
        { t: 12.2, target: { cell: [7, 3], h: 0.4 }, tip: '' },
        { t: 14.2, target: { cell: [8, 3], h: 0.4 }, tip: '' },
        { t: 16.2, target: { cell: [8, 5], h: 0.3 }, tip: '' }
      ];
      this.downEvents = [
        { t: 2.22, down: true }, { t: 4.55, down: false },
        { t: 9.38, down: true }, { t: 9.48, down: false },
        { t: 6.74, down: true }, { t: 6.86, down: false }
      ];
      this._actions = [
        { t: 2.20, fn: (app) => app.demoBeginCardDrag('gateway') },
        { t: 4.56, fn: (app, r, cur) => app.demoDropCardAtCursor(cur.x, cur.y) },
        { t: 6.42, fn: () => {} },
        { t: 6.78, fn: (app) => app.confirmPending() },
        { t: 9.42, fn: (app, r, cur) => app.demoClickCanvasAtCursor(cur.x, cur.y) }
      ];
    }

    /* ================================================================ */
    /* DEMO 2 — 旁路直通                                                 */
    /* ================================================================ */
    setupDemo2() {
      const eng = this.engine, s = this.s;
      s.resources.compute = 440; s.resources.intel = 76;
      const gw = this.tower('gateway', '12,2', { hpRatio: 0.85, initialDelay: 0.4 });
      this.tower('interceptor', '13,3', { level: 2, branch: 'pierce', facing: 2.5, hpRatio: 0.86, initialDelay: 0.35 });
      this.tower('sandbox', '13,8', { level: 1, hpRatio: 0.86, initialDelay: 0.5 });
      this.tower('interceptor', '11,8', { level: 1, facing: 1.12, hpRatio: 0.88, initialDelay: 0.4 });
      this.tower('interceptor', '2,3', { level: 2, branch: 'suppress', facing: 0.58, hpRatio: 0.8, initialDelay: 0.4 });
      this.tower('sandbox', '5,8', { level: 1, hpRatio: 0.82, initialDelay: 0.5 });
      this.tower('honeypot', '6,6', { level: 1, hpRatio: 0.78, initialDelay: 0.4 });
      this.tower('repair', '7,6', { level: 1, hpRatio: 0.9, initialDelay: 0.5 });
      const W = this.mapViewW(), H = this.mapViewH();
      // two floods attacking the gateway from its passable sides
      const f1 = this.addEnemy('flood', 'C', { placeAt: '13,2', hpMul: 1.7, hpOverride: 360 });
      const f2 = this.addEnemy('flood', 'B', { placeAt: '12,1', hpMul: 1.7, hpOverride: 360 });
      const now = s.simTime;
      if (f1) { f1.mode = 'assault'; f1.curKey = '13,2'; f1.assault = { nodeKey: '12,2', neighborKey: '13,2', path: ['13,2'], idx: 0, stage: 'attack', nextHitAt: 1.5 }; }
      if (f2) { f2.mode = 'assault'; f2.curKey = '12,1'; f2.assault = { nodeKey: '12,2', neighborKey: '12,1', path: ['12,1'], idx: 0, stage: 'attack', nextHitAt: 1.75 }; }
      // A side toward tunnel / X
      this.addEnemy('worm', 'A', { placeAt: '2,1', edgeT: 0.55, hpMul: 1.15, speedMul: 1.2 });
      this.addEnemy('worm', 'A', { placeAt: '3,2', edgeT: 0.35, hpMul: 1.15, speedMul: 1.2 });
      this.addEnemy('flood', 'A', { placeAt: '4,3', edgeT: 0.3, hpMul: 1.65, hpOverride: 360, speedMul: 1.5 });
      this.addEnemy('worm', 'A', { placeAt: '4,4', edgeT: 0.55, hpMul: 1.2, speedMul: 1.2 });
      // C/B temporarily routed to X via tunnel
      this.addEnemy('flood', 'C', { placeAt: '8,2', edgeT: 0.25, hpMul: 1.55, hpOverride: 320, speedMul: 2.05 });
      this.addEnemy('worm', 'C', { placeAt: '8,3', edgeT: 0.45, hpMul: 1.2, speedMul: 1.55 });
      this.addEnemy('flood', 'B', { placeAt: '11,1', edgeT: 0.25, hpMul: 1.55, hpOverride: 320, speedMul: 2.05 });
      this.addEnemy('worm', 'B', { placeAt: '11,1', edgeT: 0.6, hpMul: 1.25, speedMul: 1.55 });
      this.addEnemy('trojan', 'B', { placeAt: '9,1', edgeT: 0.55, hpMul: 1.1, speedMul: 1.55 });
      this.scheduleSpawns([
        { t: 3.0, type: 'worm', entry: 'B', opts: { hpMul: 1.25, speedMul: 1.55 } }, { t: 3.4, type: 'worm', entry: 'C', opts: { hpMul: 1.25, speedMul: 1.55 } },
        { t: 4.6, type: 'flood', entry: 'C', opts: { hpMul: 1.55, hpOverride: 300, speedMul: 2.05 } },
        { t: 5.2, type: 'worm', entry: 'A', opts: { hpMul: 1.25, speedMul: 1.2 } }, { t: 5.8, type: 'worm', entry: 'A', opts: { hpMul: 1.25, speedMul: 1.2 } },
        { t: 6.0, type: 'flood', entry: 'B', opts: { hpMul: 1.55, hpOverride: 300, speedMul: 2.05 } },
        { t: 6.8, type: 'trojan', entry: 'C', opts: { hpMul: 1.1, speedMul: 1.55 } },
        { t: 7.8, type: 'packer', entry: 'B', opts: { hpMul: 1.65, shield: 50, speedMul: 1.6 } }, { t: 8.3, type: 'worm', entry: 'B', opts: { hpMul: 1.3, speedMul: 1.6 } },
        { t: 9.6, type: 'worm', entry: 'A', opts: { hpMul: 1.3, speedMul: 1.2 } }, { t: 10.2, type: 'worm', entry: 'A', opts: { hpMul: 1.3, speedMul: 1.2 } },
        { t: 11.0, type: 'flood', entry: 'C', opts: { hpMul: 1.55, hpOverride: 310, speedMul: 2.05 } },
        { t: 12.0, type: 'worm', entry: 'C', opts: { hpMul: 1.35, speedMul: 1.6 } }, { t: 12.7, type: 'worm', entry: 'B', opts: { hpMul: 1.35, speedMul: 1.6 } },
        { t: 13.4, type: 'packer', entry: 'C', opts: { hpMul: 1.65, shield: 50, speedMul: 1.6 } },
        { t: 14.2, type: 'flood', entry: 'B', opts: { hpMul: 1.55, hpOverride: 310, speedMul: 2.05 } },
        { t: 15.0, type: 'worm', entry: 'A', opts: { hpMul: 1.35, speedMul: 1.2 } }, { t: 15.6, type: 'worm', entry: 'C', opts: { hpMul: 1.35, speedMul: 1.6 } },
        { t: 16.2, type: 'ransomware', entry: 'B', opts: { hpMul: 1.25, speedMul: 1.5 } }
      ]);
      this.introLogs = [
        ['实战演示 // 旁路直通 · 骨干流域 三线洪峰', 'sys'],
        ['警报：双线汇聚节点已被网闸隔离，C、B 流量暂时导向数据中心 X，与 A 汇流。', 'warn'],
        ['洪泛团正在冲击网闸！节点耐久见底；A 的隧道链路仍在承载流量。', 'info']
      ];
      const wide = { gx: 8.5, gz: 5.0, az: -0.28, elev: 0.92, dist: 28.0 };
      this.cameraKeys = [
        { t: 0.0, pose: wide },
        { t: 1.4, pose: { gx: 8.2, gz: 4.6, az: -0.28, elev: 0.9, dist: 25.5 } },
        { t: 2.6, pose: { gx: 11.2, gz: 2.5, az: -0.24, elev: 0.84, dist: 15.2 } },
        { t: 3.9, pose: { gx: 11.4, gz: 2.6, az: -0.24, elev: 0.84, dist: 14.2 } },
        { t: 4.6, pose: { gx: 11.2, gz: 2.9, az: -0.26, elev: 0.86, dist: 14.8 } },
        { t: 5.6, pose: { gx: 9.4, gz: 3.7, az: -0.3, elev: 0.88, dist: 16.0 } },
        { t: 6.8, pose: { gx: 4.8, gz: 3.9, az: -0.28, elev: 0.86, dist: 14.6 } },
        { t: 8.8, pose: { gx: 4.2, gz: 4.1, az: -0.26, elev: 0.85, dist: 14.0 } },
        { t: 10.8, pose: { gx: 4.4, gz: 4.4, az: -0.28, elev: 0.86, dist: 15.0 } },
        { t: 12.4, pose: { gx: 9.8, gz: 5.0, az: -0.34, elev: 0.88, dist: 16.6 } },
        { t: 14.4, pose: { gx: 11.4, gz: 5.4, az: -0.34, elev: 0.86, dist: 15.2 } },
        { t: 16.6, pose: { gx: 10.4, gz: 5.6, az: -0.3, elev: 0.88, dist: 16.8 } },
        { t: 19.0, pose: { gx: 8.6, gz: 5.2, az: -0.28, elev: 0.92, dist: 22.0 } }
      ];
      const cardItem = (app) => app.uiTarget('.item-card[data-card="protocol_downgrade"]');
      const confirmOk = (app) => { const el = document.querySelector('#confirmBar [data-cb-ok]'); return el ? app.rectCenter(el) : null; };
      this.cursorKeys = [
        { t: 0.0, target: { xy: [0.56, 0.58] } },
        { t: 1.4, target: { cell: [12, 2], h: 0.6 }, tip: '双线汇聚节点 · 网闸耐久告急' },
        { t: 2.4, target: { cell: [13, 2], h: 0.35 }, tip: '洪泛团正在冲击网闸' },
        { t: 4.25, target: { cell: [13, 2], h: 0.35 }, tip: '设备旁路直通！' },
        { t: 4.9, target: { cell: [12, 3], h: 0.35 }, tip: 'C、B 路线改回旧专线' },
        { t: 6.15, target: cardItem, tip: '协议降级 · 投放于链路区域' },
        { t: 6.9, target: cardItem, tip: '点击选择道具' },
        { t: 8.25, target: { cell: [4, 4], h: 0.25 }, tip: 'A 路线 · 隧道链路 预览' },
        { t: 8.8, target: { cell: [4, 4], h: 0.25 }, tip: '影响范围与改道预览' },
        { t: 10.6, target: confirmOk, tip: '确认投放' },
        { t: 11.1, target: confirmOk, tip: '旧协议生效' },
        { t: 12.6, target: { cell: [12, 8], h: 0.4 }, tip: '旧专线 → 数据中心 Y' },
        { t: 14.2, target: { cell: [13, 3], h: 0.75 }, tip: '拦截器 · 查看详情' },
        { t: 15.4, target: { cell: [13, 3], h: 0.75 }, tip: '' },
        { t: 17.0, target: { cell: [10, 7], h: 0.35 }, tip: '' },
        { t: 19.0, target: { cell: [8, 5.4], h: 0.3 }, tip: '' }
      ];
      this.downEvents = [
        { t: 6.72, down: true }, { t: 6.83, down: false },
        { t: 8.86, down: true }, { t: 8.96, down: false },
        { t: 10.96, down: true }, { t: 11.06, down: false },
        { t: 14.16, down: true }, { t: 14.26, down: false }
      ];
      this._actions = [
        { t: 4.25, fn: (app) => app.demoBreakIsolatedNode('12,2') },
        { t: 6.78, fn: (app) => app.startItemMode('protocol_downgrade') },
        { t: 8.92, fn: (app, r, cur) => app.demoClickItemTargetAtCursor(cur.x, cur.y) },
        { t: 11.02, fn: (app) => app.confirmPending() },
        { t: 14.22, fn: (app, r, cur) => app.demoClickCanvasAtCursor(cur.x, cur.y) }
      ];
    }

    /* ================================================================ */
    /* DEMO 3 — 蛰影现身                                                 */
    /* ================================================================ */
    setupDemo3() {
      const eng = this.engine, s = this.s;
      s.resources.compute = 420; s.resources.intel = 58;
      this.tower('firewall', '11,2', { level: 2, hpRatio: 1.0, initialDelay: 0.4 });
      this.tower('interceptor', '11,3', { level: 2, branch: 'suppress', facing: 0.9, hpRatio: 0.5, encryptedFor: 40, initialDelay: 0.3 });
      this.tower('interceptor', '11,5', { level: 1, facing: 0.9, hpRatio: 0.62, initialDelay: 0.4 });
      this.tower('interceptor', '5,6', { level: 2, branch: 'pierce', facing: -2.32, hpRatio: 0.7, initialDelay: 0.35 });
      this.tower('sandbox', '5,3', { level: 1, hpRatio: 0.84, initialDelay: 0.5 });
      this.tower('repair', '9,4', { level: 1, hpRatio: 0.9, initialDelay: 0.5 });
      // Boss 蛰影 at phase 1 (提权) on right ops-ring passage
      const boss = this.addEnemy('boss_zheying', 'C', { placeAt: '12,3', edgeT: 0.16, hpOverride: 2700, bossPhase: 1, attackTimer: 0.5, speedMul: 1.15 });
      if (boss) { boss.maxHp = 6000; boss.hp = 2700; boss.armor = 0.35; boss.permanentReveal = true; boss.revealed = true; boss.nextLockAt = 0; boss.nextAbilityAt = 0; }
      // left path A pressure
      this.addEnemy('worm', 'A', { placeAt: '3,2', edgeT: 0.4, hpMul: 1.25, speedMul: 1.45 });
      this.addEnemy('trojan', 'A', { placeAt: '2,2', edgeT: 0.35, hpMul: 1.1, speedMul: 1.35 });
      this.addEnemy('worm', 'A', { placeAt: '4,3', edgeT: 0.62, hpMul: 1.25, speedMul: 1.45 });
      this.addEnemy('flood', 'A', { placeAt: '4,3', edgeT: 0.25, hpMul: 1.5, hpOverride: 310, speedMul: 1.55 });
      // B side blocked at firewall (11,2)
      this.addEnemy('worm', 'B', { placeAt: '9,2', edgeT: 0.45, hpMul: 1.2, speedMul: 1.45 });
      this.addEnemy('worm', 'B', { placeAt: '10,2', edgeT: 0.2, hpMul: 1.2, speedMul: 1.45 });
      this.addEnemy('flood', 'B', { placeAt: '10,2', edgeT: 0.62, hpMul: 1.45, hpOverride: 300, speedMul: 1.55 });
      // C 入口的后续增援将在锁路生效后从左侧通道进入，确保锁路预警区域清晰可读
      this.scheduleSpawns([
        { t: 1.4, type: 'worm', entry: 'A', opts: { hpMul: 1.25, speedMul: 1.45 } },
        { t: 2.1, type: 'worm', entry: 'B', opts: { hpMul: 1.25, speedMul: 1.45 } }, { t: 2.7, type: 'trojan', entry: 'B', opts: { hpMul: 1.1, speedMul: 1.4 } },
        { t: 3.8, type: 'flood', entry: 'A', opts: { hpMul: 1.5, hpOverride: 310, speedMul: 1.55 } },
        { t: 4.8, type: 'packer', entry: 'B', opts: { hpMul: 1.65, shield: 50, speedMul: 1.55 } }, { t: 5.3, type: 'worm', entry: 'B', opts: { hpMul: 1.3, speedMul: 1.45 } },
        { t: 7.2, type: 'flood', entry: 'C', opts: { hpMul: 1.5, hpOverride: 310, speedMul: 1.55 } }, { t: 7.8, type: 'worm', entry: 'C', opts: { hpMul: 1.3, speedMul: 1.45 } },
        { t: 8.4, type: 'worm', entry: 'A', opts: { hpMul: 1.3, speedMul: 1.45 } },
        { t: 9.2, type: 'worm', entry: 'C', opts: { hpMul: 1.3, speedMul: 1.45 } }, { t: 10.0, type: 'worm', entry: 'B', opts: { hpMul: 1.3, speedMul: 1.45 } },
        { t: 11.4, type: 'flood', entry: 'B', opts: { hpMul: 1.5, hpOverride: 310, speedMul: 1.55 } }, { t: 12.0, type: 'trojan', entry: 'A', opts: { hpMul: 1.1, speedMul: 1.4 } },
        { t: 13.0, type: 'worm', entry: 'C', opts: { hpMul: 1.35, speedMul: 1.45 } }, { t: 13.8, type: 'packer', entry: 'A', opts: { hpMul: 1.65, shield: 50, speedMul: 1.55 } },
        { t: 14.6, type: 'worm', entry: 'B', opts: { hpMul: 1.35, speedMul: 1.45 } }, { t: 15.5, type: 'flood', entry: 'C', opts: { hpMul: 1.5, hpOverride: 310, speedMul: 1.55 } },
        { t: 16.4, type: 'worm', entry: 'C', opts: { hpMul: 1.35, speedMul: 1.45 } }, { t: 17.4, type: 'worm', entry: 'B', opts: { hpMul: 1.35, speedMul: 1.45 } }
      ]);
      this.introLogs = [
        ['实战演示 // 蛰影现身 · 气隙深层 第 16 波', 'sys'],
        ['警报：蛰影已进入“提权”阶段，运维环东段防守告急。拦截器 (11,3) 被勒索者加密！', 'warn'],
        ['修复进程位于 (9,4)。其“冗余切换”可为附近友塔提供护盾并解除加密。', 'info']
      ];
      const wide = { gx: 8.5, gz: 5.0, az: -0.28, elev: 0.93, dist: 27.0 };
      this.cameraKeys = [
        { t: 0.0, pose: wide },
        { t: 1.3, pose: { gx: 8.0, gz: 4.7, az: -0.28, elev: 0.9, dist: 25.0 } },
        { t: 2.3, pose: { gx: 11.2, gz: 3.9, az: -0.3, elev: 0.84, dist: 15.4 } },
        { t: 4.0, pose: { gx: 11.4, gz: 4.9, az: -0.3, elev: 0.82, dist: 14.0 } },
        { t: 6.2, pose: { gx: 11.3, gz: 5.3, az: -0.3, elev: 0.84, dist: 15.0 } },
        { t: 7.2, pose: { gx: 8.4, gz: 4.5, az: -0.3, elev: 0.88, dist: 15.6 } },
        { t: 8.6, pose: { gx: 9.8, gz: 4.3, az: -0.34, elev: 0.86, dist: 14.8 } },
        { t: 10.2, pose: { gx: 10.0, gz: 4.3, az: -0.34, elev: 0.86, dist: 14.6 } },
        { t: 12.4, pose: { gx: 10.0, gz: 4.5, az: -0.32, elev: 0.87, dist: 15.4 } },
        { t: 14.8, pose: { gx: 9.0, gz: 4.9, az: -0.3, elev: 0.88, dist: 18.0 } },
        { t: 17.2, pose: { gx: 8.4, gz: 5.0, az: -0.28, elev: 0.9, dist: 19.0 } },
        { t: 20.0, pose: { gx: 8.5, gz: 5.0, az: -0.28, elev: 0.92, dist: 21.0 } }
      ];
      const confirmOk = (app) => { const el = document.querySelector('#confirmBar [data-cb-ok]'); return el ? app.rectCenter(el) : null; };
      const repairBtn = (app) => app.uiTarget('#selectionBody [data-action="use-skill"]');
      this.cursorKeys = [
        { t: 0.0, target: { xy: [0.56, 0.58] } },
        { t: 1.3, target: { cell: [12, 4], h: 0.8 }, tip: '蛰影 · 提权阶段' },
        { t: 3.0, target: { cell: [12, 6], h: 0.4 }, tip: '运维环锁死预警区域' },
        { t: 4.8, target: { cell: [12, 6], h: 0.4 }, tip: '前方运维环即将锁死' },
        { t: 6.2, target: { cell: [12, 7], h: 0.45 }, tip: '通路被切断 · 路线重新收敛' },
        { t: 7.5, target: { cell: [9, 4], h: 0.82 }, tip: '修复进程 · 查看技能' },
        { t: 8.75, target: { cell: [9, 4], h: 0.82 }, tip: '点击选中修复进程' },
        { t: 9.5, target: repairBtn, tip: '冗余切换 · 护盾 + 解除加密' },
        { t: 10.15, target: repairBtn, tip: '释放技能' },
        { t: 10.7, target: repairBtn, tip: '已释放' },
        { t: 11.8, target: { cell: [10, 4], h: 0.45 }, tip: '' },
        { t: 13.6, target: { cell: [8, 5], h: 0.35 }, tip: '' },
        { t: 15.5, target: { cell: [12, 4], h: 0.55 }, tip: '' },
        { t: 17.5, target: { cell: [12, 5], h: 0.4 }, tip: '' },
        { t: 19.7, target: { cell: [8.5, 5], h: 0.3 }, tip: '' }
      ];
      this.downEvents = [
        { t: 8.72, down: true }, { t: 8.84, down: false },
        { t: 10.12, down: true }, { t: 10.24, down: false }
      ];
      this._actions = [
        { t: 3.0, fn: (app) => app.demoTriggerBossPhase(2) },
        { t: 8.78, fn: (app, r, cur) => app.demoClickCanvasAtCursor(cur.x, cur.y) },
        { t: 10.18, fn: (app) => app.demoUseSkillByType('repair') }
      ];
    }

    mapViewW() { return this.mapDef.rows[0].length; }
    mapViewH() { return this.mapDef.rows.length; }

    /* ================================================================ */
    /* Runner runtime                                                    */
    /* ================================================================ */
    cameraAt(t) {
      const keys = this.cameraKeys;
      if (t <= keys[0].t) return Object.assign({}, keys[0].pose);
      if (t >= keys[keys.length - 1].t) return Object.assign({}, keys[keys.length - 1].pose);
      let k = 0; while (k < keys.length - 2 && t > keys[k + 1].t) k++;
      const a = keys[k], b = keys[k + 1]; const u = easeInOut((t - a.t) / Math.max(0.0001, b.t - a.t));
      const p = a.pose, q = b.pose;
      return { gx: p.gx + (q.gx - p.gx) * u, gz: p.gz + (q.gz - p.gz) * u, az: p.az + (q.az - p.az) * u, elev: p.elev + (q.elev - p.elev) * u, dist: p.dist + (q.dist - p.dist) * u };
    }

    targetPos(target, app, t) {
      if (!target) return null;
      if (typeof target === 'function') { try { return target(app); } catch (e) { return null; } }
      if (target.xy) return { x: target.xy[0] * window.innerWidth, y: target.xy[1] * window.innerHeight };
      if (target.el) { const el = document.querySelector(target.el); return el ? app.rectCenter(el) : null; }
      if (target.cell) {
        const gx = target.cell[0], gz = target.cell[1]; const h = target.h == null ? WORLD.Y_LANE + 0.25 : target.h;
        const p = app.renderer.projectGrid(gx, gz, h);
        return p.visible ? { x: p.x, y: p.y } : { x: window.innerWidth * 0.5, y: window.innerHeight * 0.5 };
      }
      return null;
    }

    cursorAt(t, appOverride) {
      const app = appOverride || this.app, keys = this.cursorKeys;
      let pt = null, tip = '';
      // resolve interpolation
      if (t <= keys[0].t) { pt = this.targetPos(keys[0].target, app, t) || { x: window.innerWidth * 0.5, y: window.innerHeight * 0.55 }; tip = keys[0].tip || ''; }
      else if (t >= keys[keys.length - 1].t) { const k = keys[keys.length - 1]; pt = this.targetPos(k.target, app, t) || this._lastPt || { x: window.innerWidth * 0.5, y: window.innerHeight * 0.55 }; tip = k.tip || ''; }
      else {
        let k = 0; while (k < keys.length - 2 && t > keys[k + 1].t) k++;
        const a = keys[k], b = keys[k + 1];
        const pa = this.targetPos(a.target, app, t) || this._lastPt || { x: window.innerWidth * 0.5, y: window.innerHeight * 0.55 };
        const pb = this.targetPos(b.target, app, t) || pa;
        const u = easeInOut((t - a.t) / Math.max(0.0001, b.t - a.t));
        pt = { x: pa.x + (pb.x - pa.x) * u, y: pa.y + (pb.y - pa.y) * u };
        tip = u < 0.5 ? (a.tip || '') : (b.tip || '');
      }
      this._lastPt = pt;
      // down state & ripple
      let down = false, ripple = false;
      for (const ev of this.downEvents) { if (ev.t <= t) { if (ev.down) down = true; else down = false; if (ev.down && t - ev.t < 0.34) ripple = true; } }
      return { x: pt.x, y: pt.y, down, ripple, tip, showTip: !!tip };
    }

    captionAt(t) {
      const caps = this.demo.captions || [];
      if (!caps.length) return '';
      // 收尾帧（含导出最后一帧 t === duration）继续保留最后一条字幕，避免片尾字幕闪烁消失
      if (t >= this.duration - 1e-6) return caps[caps.length - 1].text;
      for (const c of caps) if (t >= c.t && t < c.end) return c.text;
      return '';
    }

    collectBannerEvents() {
      const evs = this.engine.events || [];
      for (let i = 0; i < evs.length; i++) {
        const ev = evs[i];
        if (ev.seq <= this._bannerSeq) continue;
        this._bannerSeq = ev.seq;
        if (ev.type === 'bossPhase') {
          this._bannerEvents.push({
            t: ev.t, until: ev.t + 2.6, variant: '',
            kicker: 'BOSS PHASE SHIFT', title: (ev.name || 'Boss') + ' · ' + (ev.phaseName || '')
          });
        }
      }
    }
    applyBannerAt(t) {
      this.collectBannerEvents();
      let active = null;
      for (const b of this._bannerEvents) if (t >= b.t - 1e-6 && t < b.until - 1e-6) active = b;
      const ui = this.app.ui, el = ui.el.banner;
      if (active) {
        if (this._bannerCur !== active) { this._bannerCur = active; ui.setSystemBanner(active.kicker, active.title, active.variant); }
        else el.classList.remove('hidden');
      } else if (this._bannerCur) {
        this._bannerCur = null; el.classList.add('hidden');
      }
    }

    setCamera(t) {
      const pose = this.cameraAt(t);
      this.app.renderer.setCinePose(pose); this.app.renderer.updateCamera(0);
    }
    setCameraPose(pose) {
      this.app.renderer.setCinePose(pose); this.app.renderer.updateCamera(0);
    }

    runDueActions(limitTime) {
      for (const a of this._actions) {
        if (this._executed.has(a._i)) continue;
        if (a.t > limitTime + 1e-7) break;
        this._executed.add(a._i);
        // camera & cursor at the action time
        this.setCamera(a.t);
        const cur = this.cursorAt(a.t);
        try { a.fn(this.app, this, cur, a.t); } catch (e) { console.warn('[demo action]', this.runId, a.t, e); }
      }
    }

    stepTicksTo(targetTick) {
      let guard = 0;
      while (this.tick < targetTick && guard++ < 12000) {
        const boundary = (this.tick + 1) / 60;
        this.runDueActions(boundary);
        this.engine.update(FIXED);
        this.tick++;
      }
    }

    prepareView(t) {
      this.setCamera(t);
      this.applyBannerAt(t);
      this.app.ui.pruneDemoToasts(this.engine.state.simTime);
      const cur = this.cursorAt(t);
      if (this.app.drag && this.app.drag.demo) {
        try { this.app.demoUpdateDragAtCursor(cur.x, cur.y); } catch (e) {}
      }
      if (this.app.itemMode) {
        try { this.app.updateItemPreview(cur.x, cur.y); } catch (e) {}
      }
      if (cur.ripple && !this._ripPrev) this.app.ui.pulseCursor();
      this._ripPrev = cur.ripple;
      this.app.ui.updateDemoUI(this.demo, t, cur, this.captionAt(t));
      return cur;
    }

    advanceToTime(t, opts) {
      opts = opts || {};
      t = Math.max(0, Math.min(this.duration, t));
      const targetTick = Math.floor(t * 60 + 1e-6);
      this.stepTicksTo(targetTick);
      this.time = t;
      const cur = this.prepareView(t);
      return cur;
    }
  }

  CG.DemoRunner = DemoRunner;
})(typeof window !== 'undefined' ? window : globalThis);
