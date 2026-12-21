/* 动态路由塔防 —— 实战演示：按游戏时间驱动的编排（假鼠标、镜头、字幕、操作），以及视频导出接口 */
window.G = window.G || {};
(function () {
  'use strict';
  const S = G.Sim, UI = G.UI, A = G.Audio, T = window.THREE;

  function ease(k) { return k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2; }
  function cellPos(app, key, dy) { const c = app.game.M.byId.get(key); return app.view.worldToScreen({ x: c.wx, y: c.wy + (dy || 0.4), z: c.wz }); }
  function elPos(sel) { const el = document.querySelector(sel); if (!el) return { x: 0, y: 0 }; const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }
  // 把敌人放到某格并朝路线前方前进
  function put(type, entry, cell, prog, opts) { const g = G.App.game; const e = S.spawnEnemy(g, entry, type, Object.assign({ cell: cell }, opts || {})); if (!e) return null; e.to = g.routes.next.get(cell) || null; e.prog = prog != null ? prog : 0; if (opts && opts.revealed) e.revealed = true; return e; }
  function centroid(g, filter) { const es = g.enemies.filter(e => !e.dead && !e.fly && (!filter || filter(e))); if (!es.length) return null; let x = 0, z = 0; for (const e of es) { x += e.x; z += e.z; } return { x: x / es.length, z: z / es.length }; }

  const Demo = {
    cur: null,
    start(app, id, exportMode) {
      const def = this.defs[id]; if (!def) return;
      app.mode = exportMode ? 'export' : 'demo'; app.itemMode = null; app.drag = null; app.aim = null;
      const g = S.createGame(def.map, { seed: def.seed || 7, cpu: def.cpu || 2000, intel: def.intel || 20 });
      app.game = g; def.setup(g, app);
      g.phase = 'demo'; g.paused = false; g.speed = 1;
      app.view.buildMap(g); FX.reset(); UI.setSelection(null); UI.showScreen('battle'); UI.el['demo-ui'].classList.remove('hidden');
      UI.el['demo-title'].innerHTML = '<span class="demo-tag">实战演示</span>' + def.title;
      if (!exportMode) { A.init(); A.startMusic(g.def.theme); }
      this.cur = { id, def, idx: 0, cursor: { x: innerWidth / 2, y: innerHeight / 2, sx: innerWidth / 2, sy: innerHeight / 2, tx: innerWidth / 2, ty: innerHeight / 2, t0: 0, t1: 0, pressed: false, visible: true, tfn: null }, cam: null, ended: false, exportMode };
      const v = app.view; v.cam.userMoved = true; v.defaultCam(); v.focus({ x: 0, z: 0 }, v.cam.tDist, 0, 0.88, true);
      UI.fakeCursor(this.cur.cursor.x, this.cur.cursor.y, false);
      this.update(app, g, 0);
    },
    stop(app) {
      UI.el['demo-ui'].classList.add('hidden'); UI.fakeCursor(0, 0, false); UI.ghost(0, 0, false); UI.subtitle(null); this.cur = null;
    },
    // target 可以是固定点，也可以是返回屏幕坐标的函数（镜头移动时每帧重新取位置）
    moveCursor(target, t0, dur) { const c = this.cur.cursor; const cur = this.cursorTarget(); c.sx = cur.x; c.sy = cur.y; c.tfn = typeof target === 'function' ? target : null; if (c.tfn) { const p = c.tfn(); c.tx = p.x; c.ty = p.y; } else { c.tx = target.x; c.ty = target.y; } c.t0 = t0; c.t1 = t0 + dur; },
    cursorTarget() { const c = this.cur.cursor; if (c.tfn) { const p = c.tfn(); c.tx = p.x; c.ty = p.y; } return { x: c.tx, y: c.ty }; },
    update(app, g, dt) {
      const C = this.cur; if (!C || C.ended) return; const def = C.def; const c = C.cursor;
      while (C.idx < def.steps.length && g.t >= def.steps[C.idx].t) { const st = def.steps[C.idx++]; try { st.fn(C, app, g); } catch (e) { console.error('demo step', e); } }
      const tgt = this.cursorTarget();
      const k = c.t1 > c.t0 ? Math.min(1, Math.max(0, (g.t - c.t0) / (c.t1 - c.t0))) : 1; const e = ease(k);
      c.x = c.sx + (tgt.x - c.sx) * e; c.y = c.sy + (tgt.y - c.sy) * e;
      UI.fakeCursor(c.x, c.y, c.visible, c.pressed);
      if (app.drag) { app.drag.x = c.x; app.drag.y = c.y; app.moveDrag(c.x, c.y); UI.ghost(c.x, c.y, true); }
      if (app.aim) { app.moveAim(c.x, c.y); }
      if (C.camFollow) { const p = C.camFollow(g); if (p) app.view.focus(p, C.camDist || 34, C.camYaw, C.camPitch); }
      if (g.t >= def.duration && !C.exportMode) { C.ended = true; setTimeout(() => app.exitDemo(), 600); }
    },
    defs: {
      // ---------- 1 分段取舍：隔离西边界，A 改走 DMZ 互联 ----------
      'demo-1': {
        map: 'seg', title: '分段取舍 · 分段内网', duration: 17, seed: 11,
        setup(g, app) {
          const cpu = g.cpu; g.cpu = 99999; g.intel = 99;
          S.deploy(g, 'firewall', '0:6:6'); S.deploy(g, 'honeypot', '0:5:6');
          S.deploy(g, 'interceptor', '0:8:5', -Math.PI / 2); S.upgradeTower(g, g.towers[g.towers.length - 1].id, 'pierce');
          S.deploy(g, 'interceptor', '0:10:9', Math.PI); S.upgradeTower(g, g.towers[g.towers.length - 1].id, 'suppress');
          S.deploy(g, 'sandbox', '0:8:9'); S.deploy(g, 'repair', '0:10:11');
          S.deploy(g, 'interceptor', '0:12:2', Math.PI / 2); S.upgradeTower(g, g.towers[g.towers.length - 1].id, 'pierce');
          g.cpu = cpu; g.intel = 12;
          // A 入口的蠕虫与木马正涌向西边界节点
          put('worm', 'A', '0:3:2', 0.2); put('worm', 'A', '0:3:2', 0.55); put('worm', 'A', '0:3:1', 0.3); put('trojan', 'A', '0:3:1', 0.7); put('worm', 'A', '0:3:2', 0.85); put('worm', 'A', '0:3:3', 0.2);
          put('worm', 'B', '0:15:4', 0.4); put('worm', 'B', '0:15:5', 0.1); put('trojan', 'B', '0:15:2', 0.6); put('worm', 'B', '0:15:2', 0.9);
        },
        steps: [
          { t: 0.0, fn: (C, app, g) => { UI.subtitle('分段内网：入口 A「门户网站」的流量正经西边界节点涌入办公网段，办公网段的防火墙压力上升'); app.view.focus({ x: -10, z: -10 }, 44, 0, 0.8); C.camDist = 44; C.camYaw = 0; C.camPitch = 0.8; C.cursor.visible = false; } },
          { t: 2.4, fn: (C, app, g) => { C.cursor.visible = true; const p = elPos('.tower-card[data-type="gate"]'); C.cursor.sx = C.cursor.x = p.x - 120; C.cursor.sy = C.cursor.y = p.y + 60; Demo.moveCursor(p, g.t, 1.3); } },
          { t: 3.8, fn: (C, app, g) => { C.cursor.pressed = true; app.beginDrag('gate', { clientX: C.cursor.x, clientY: C.cursor.y }); UI.subtitle('把网闸拖到西边界节点 —— 预览显示 A 将折向 DMZ 互联，与 B 汇流'); } },
          { t: 4.1, fn: (C, app, g) => { Demo.moveCursor(() => cellPos(app, '0:3:3'), g.t, 1.8); C.camFollow = () => ({ x: -14, z: -16 }); C.camDist = 32; } },
          { t: 7.4, fn: (C, app, g) => { C.cursor.pressed = false; app.endDrag(C.cursor.x, C.cursor.y); UI.subtitle('确认隔离：节点封闭，A 的敌人从所在位置掉头，改走顶部的 DMZ 互联链路'); } },
          { t: 7.7, fn: (C, app, g) => { C.camFollow = (gg) => centroid(gg, e => e.entryId !== 'B') || { x: -14, z: -16 }; C.camDist = 34; C.cursor.visible = false; } },
          { t: 10.2, fn: (C, app, g) => { put('flood', 'A', '0:3:2', 0.3); put('worm', 'A', '0:3:1', 0.2); put('worm', 'A', '0:3:1', 0.6); UI.subtitle('一支洪泛团直扑新隔离的西边界节点，网闸承受重击 —— 隔离需要付出代价'); C.camFollow = (gg) => { const f = gg.enemies.find(e => e.type === 'flood'); return f ? { x: f.x, z: f.z } : { x: -14, z: -16 }; }; C.camDist = 28; } },
          { t: 13.6, fn: (C, app, g) => { C.camFollow = (gg) => centroid(gg) || { x: -10, z: -10 }; C.camDist = 40; const gate = g.towers.find(t => t.type === 'gate'); UI.subtitle(gate ? ('网闸耐久 ' + Math.max(0, gate.hp).toFixed(0) + ' / ' + gate.maxHp + '，守方击退了掉头的蠕虫，但木马仍沿 DMZ 互联推进') : '网闸被冲毁，节点恢复直通 —— 路线再次收敛'); } },
          { t: 16.0, fn: (C) => UI.subtitle('') },
        ]
      },
      // ---------- 2 旁路直通：洪峰冲垮网闸，C、B 改回原数据中心；投下协议降级 ----------
      'demo-2': {
        map: 'backbone', title: '旁路直通 · 骨干流域洪峰', duration: 20, seed: 5,
        setup(g, app) {
          const cpu = g.cpu; g.cpu = 99999; g.intel = 99;
          S.deploy(g, 'gate', '0:17:4');
          S.deploy(g, 'interceptor', '0:13:5', Math.PI / 2); S.upgradeTower(g, g.towers[g.towers.length - 1].id, 'pierce');
          S.deploy(g, 'interceptor', '0:15:5', Math.PI / 2); S.upgradeTower(g, g.towers[g.towers.length - 1].id, 'suppress');
          S.deploy(g, 'sandbox', '0:13:6'); S.deploy(g, 'repair', '0:15:6');
          S.deploy(g, 'interceptor', '0:10:6', Math.PI); S.upgradeTower(g, g.towers[g.towers.length - 1].id, 'pierce');
          S.deploy(g, 'interceptor', '0:8:6', 0); S.upgradeTower(g, g.towers[g.towers.length - 1].id, 'pierce');
          S.deploy(g, 'firewall', '0:10:4'); S.deploy(g, 'honeypot', '0:9:4');
          S.deploy(g, 'interceptor', '0:10:10', -3 * Math.PI / 4); S.upgradeTower(g, g.towers[g.towers.length - 1].id, 'suppress');
          S.deploy(g, 'interceptor', '0:8:8', 0); S.upgradeTower(g, g.towers[g.towers.length - 1].id, 'suppress');
          S.deploy(g, 'interceptor', '0:15:8', 0); S.upgradeTower(g, g.towers[g.towers.length - 1].id, 'pierce');
          S.deploy(g, 'interceptor', '0:15:11', 0); S.upgradeTower(g, g.towers[g.towers.length - 1].id, 'suppress');
          S.deploy(g, 'firewall', '0:17:6');
          g.cpu = cpu; g.intel = 10;
          // 洪泛团逼近汇聚节点上的网闸
          put('flood', 'C', '0:19:4', 0.2); put('flood', 'B', '0:16:4', 0.3); put('worm', 'C', '0:20:4', 0.1); put('worm', 'B', '0:17:3', 0.5); put('trojan', 'C', '0:19:3', 0.2);
          // A 的流量在北岸向隧道推进
          put('worm', 'A', '0:8:4', 0.3); put('worm', 'A', '0:9:4', 0.1); put('trojan', 'A', '0:7:4', 0.6); put('worm', 'A', '0:10:4', 0.2); put('trojan', 'A', '0:8:4', 0.8);
          // B、C 被导向隧道
          put('worm', 'B', '0:14:4', 0.4); put('worm', 'C', '0:12:4', 0.2); put('trojan', 'C', '0:11:4', 0.7); put('worm', 'C', '0:13:4', 0.6);
        },
        steps: [
          { t: 0.0, fn: (C, app, g) => { UI.subtitle('骨干流域洪峰：汇聚节点被网闸隔离，C、B 的流量被导向数据中心 X'); app.view.focus({ x: 10, z: -8 }, 40, 0, 0.8); C.camDist = 40; C.camYaw = 0; C.camPitch = 0.8; C.cursor.visible = false; } },
          { t: 2.4, fn: (C, app, g) => { C.camFollow = () => { const f = g.enemies.find(e => e.type === 'flood'); return f ? { x: f.x, z: f.z } : { x: 16, z: -12 }; }; C.camDist = 26; UI.subtitle('洪泛团离开原路线，冲向被隔离的汇聚节点，重击网闸'); } },
          { t: 5.8, fn: (C, app, g) => { const gate = g.towers.find(t => t.type === 'gate'); if (gate) gate.hp = Math.min(gate.hp, 160); UI.subtitle('网闸即将被冲垮 —— 节点一旦恢复直通，C、B 的路线会改回原来的数据中心 Y'); } },
          { t: 7.6, fn: (C, app, g) => { const gate = g.towers.find(t => t.type === 'gate'); if (gate) S.hurtTower(g, gate, 9999, 'enemy'); } },
          { t: 7.9, fn: (C, app, g) => { UI.subtitle('旁路直通：节点重新开放，C、B 的路线改回数据中心 Y，流量从隧道口折返'); } },
          { t: 9.2, fn: (C, app, g) => { C.camFollow = () => ({ x: 2, z: -10 }); C.camDist = 32; C.cursor.visible = true; const p = elPos('.item-card[data-item="downgrade"]'); C.cursor.sx = C.cursor.x = p.x - 140; C.cursor.sy = C.cursor.y = p.y + 40; Demo.moveCursor(p, g.t, 1.2); } },
          { t: 10.5, fn: (C, app, g) => { C.cursor.pressed = true; } },
          { t: 10.7, fn: (C, app, g) => { C.cursor.pressed = false; app.beginItem('downgrade'); UI.subtitle('同时在 A 的路线上投下协议降级：这片链路切换为旧协议'); } },
          { t: 10.9, fn: (C, app, g) => { Demo.moveCursor(() => cellPos(app, '0:10:4'), g.t, 1.5); } },
          { t: 12.5, fn: (C, app, g) => { C.cursor.pressed = true; } },
          { t: 12.7, fn: (C, app, g) => { C.cursor.pressed = false; const c = g.M.byId.get('0:10:4'); S.useItem(g, 'downgrade', c.id); app.itemMode = null; app.clearPreview(); UI.cursorTip(null); UI.subtitle('协议降级生效：A 的敌人减速、木马显形，并按新的通行速度重新选择路线'); } },
          { t: 13.2, fn: (C, app, g) => {
            // 第二波压力：B、C 沿旧路涌向数据中心 Y，A 的后续流量进入降级区
            for (let i = 0; i < 5; i++) put('trojan', 'B', '0:17:2', 0.1 + i * 0.12, { revealed: i % 2 === 0 });
            for (let i = 0; i < 4; i++) put('worm', 'B', '0:17:3', 0.1 + i * 0.15);
            put('ransom', 'B', '0:16:3', 0.3); put('flood', 'C', '0:20:3', 0.2); for (let i = 0; i < 4; i++) put('worm', 'C', '0:19:4', 0.1 + i * 0.15);
            for (let i = 0; i < 4; i++) put('worm', 'A', '0:8:4', 0.1 + i * 0.12); put('trojan', 'A', '0:9:4', 0.5);
            C.cursor.visible = false; C.camFollow = () => centroid(g, e => e.entryId !== 'A') || { x: 24, z: 4 }; C.camDist = 34; UI.subtitle('B、C 的后续流量沿旧路涌向数据中心 Y，A 的流量在降级链路上减速');
          } },
          { t: 16.2, fn: (C, app, g) => { UI.subtitle('拦截器与沙箱收割减速的流量，但勒索者加密了防线上的设备，一支洪泛团冲过了封锁'); } },
          { t: 18.6, fn: (C) => UI.subtitle('') },
        ]
      },
      // ---------- 3 蛰影现身：锁死运维环，路线重新收敛，释放冗余切换 ----------
      'demo-3': {
        map: 'airgap', title: '蛰影现身 · 气隙深层第 16 波', duration: 18, seed: 3,
        setup(g, app) {
          const cpu = g.cpu; g.cpu = 99999; g.intel = 99; g.waveIdx = 15;
          S.deploy(g, 'firewall', '0:13:11'); S.upgradeTower(g, g.towers[g.towers.length - 1].id);
          S.deploy(g, 'firewall', '0:9:12'); S.upgradeTower(g, g.towers[g.towers.length - 1].id);
          S.deploy(g, 'repair', '0:11:11'); S.upgradeTower(g, g.towers[g.towers.length - 1].id);
          S.deploy(g, 'interceptor', '0:16:11', Math.PI); S.upgradeTower(g, g.towers[g.towers.length - 1].id, 'pierce');
          S.deploy(g, 'interceptor', '0:14:8', -3 * Math.PI / 4); S.upgradeTower(g, g.towers[g.towers.length - 1].id, 'suppress');
          S.deploy(g, 'interceptor', '0:7:11', 0); S.upgradeTower(g, g.towers[g.towers.length - 1].id, 'pierce');
          S.deploy(g, 'interceptor', '0:11:4', Math.PI / 2); S.upgradeTower(g, g.towers[g.towers.length - 1].id, 'pierce');
          S.deploy(g, 'sandbox', '0:7:4'); S.deploy(g, 'honeypot', '0:13:12');
          g.cpu = cpu; g.intel = 8;
          // 蛰影从西侧运维环南下，处于破坏阶段
          const boss = put('boss_zhe', 'A', '0:6:8', 0.3); boss.bossPhase = 'destroy'; boss.hp = boss.maxHp * 0.4; boss.revealed = true; boss.abilCd = 0.6; boss.speedMul = 1.2; boss.side = 0;
          const fwB = g.towers.find(t => t.cell === '0:13:11'); fwB.hp = 620; fwB.encUntil = 0;
          // 护卫：B 的木马与蠕虫沿东侧运维环压向安全联锁核心
          put('trojan', 'B', '0:13:8', 0.2, { revealed: true }); put('worm', 'B', '0:13:8', 0.7); put('worm', 'B', '0:13:9', 0.3); put('trojan', 'B', '0:13:9', 0.8, { revealed: true });
        },
        steps: [
          { t: 0.0, fn: (C, app, g) => { UI.subtitle('气隙深层第 16 波：蛰影进入破坏阶段，沿西侧运维环南下，前方一段链路即将被锁死'); app.view.focus({ x: -8, z: 2 }, 40, 0, 0.8); C.camDist = 40; C.camYaw = 0; C.camPitch = 0.8; C.cursor.visible = false; } },
          { t: 0.5, fn: (C, app, g) => { C.camFollow = () => { const b = g.enemies.find(e => e.def.boss); return b ? { x: b.x + 2, z: b.z + 3 } : { x: -8, z: 2 }; }; C.camDist = 30; UI.subtitle('蛰影锁死前方一段运维环 —— 锁死前先出现预警，再封锁链路'); } },
          { t: 3.6, fn: (C, app, g) => { UI.subtitle('运维环被锁死，A 的路线改经北环接入转向安全联锁核心，蛰影本人也被迫绕行老工控总线'); } },
          { t: 4.6, fn: (C, app, g) => { for (let i = 0; i < 3; i++) put('trojan', 'B', '0:13:6', 0.1 + i * 0.15, { revealed: i !== 1 }); put('worm', 'B', '0:13:7', 0.2); put('worm', 'B', '0:13:7', 0.6); put('ransom', 'B', '0:13:5', 0.3); } },
          { t: 5.6, fn: (C, app, g) => { C.camFollow = (gg) => { const es = gg.enemies.filter(e => e.entryId === 'B' && !e.dead); if (!es.length) return { x: 26, z: 12 }; let x = 0, z = 0; for (const e of es) { x += e.x; z += e.z; } return { x: x / es.length, z: z / es.length }; }; C.camDist = 28; UI.subtitle('同时，B 的护卫流量猛攻东侧防火墙，耐久持续下降'); } },
          { t: 7.0, fn: (C, app, g) => { C.camFollow = null; app.view.focus({ x: 14, z: 12 }, 28, 0, 0.75); const p = cellPos(app, '0:11:11'); C.cursor.visible = true; C.cursor.sx = C.cursor.x = p.x + 160; C.cursor.sy = C.cursor.y = p.y + 120; Demo.moveCursor(() => cellPos(app, '0:11:11'), g.t, 1.3); UI.subtitle('选中修复进程，准备释放冗余切换'); } },
          { t: 8.4, fn: (C, app, g) => { C.cursor.pressed = true; } },
          { t: 8.6, fn: (C, app, g) => { C.cursor.pressed = false; const t = g.towers.find(x => x.type === 'repair'); UI.setSelection({ kind: 'tower', ref: t }); app.view.selected = t; A.play('click'); } },
          { t: 9.3, fn: (C, app, g) => { Demo.moveCursor(() => elPos('#sel-panel .btn.skill'), g.t, 1.2); } },
          { t: 10.6, fn: (C, app, g) => { C.cursor.pressed = true; } },
          { t: 10.8, fn: (C, app, g) => { C.cursor.pressed = false; const t = g.towers.find(x => x.type === 'repair'); if (t) S.castSkill(g, t.id); UI.subtitle('冗余切换：附近的防火墙与拦截器获得护盾并解除加密'); } },
          { t: 11.1, fn: (C, app, g) => { C.camFollow = (gg) => { const es = gg.enemies.filter(e => !e.dead && !e.fly); if (!es.length) return { x: 20, z: 12 }; let x = 0, z = 0; for (const e of es) { x += e.x; z += e.z; } return { x: x / es.length, z: z / es.length }; }; C.camDist = 30; C.camPitch = 0.75; C.cursor.visible = false; } },
          { t: 13.6, fn: (C, app, g) => { UI.subtitle('护盾抵住了护卫的攻击，绕过锁死段的蛰影也被防火墙拦下，两座核心的入口都守住了'); } },
          { t: 17.0, fn: (C) => UI.subtitle('') },
        ]
      }
    }
  };
  const FX = G.FX;

  // ---------- 视频导出 ----------
  window.videoExport = {
    runs: ['demo-1', 'demo-2', 'demo-3'],
    async begin(runId, opts) {
      const app = G.App; opts = opts || {}; const fps = opts.fps || 30;
      app.exportState = { fps, frame: 0 };
      Demo.start(app, runId, true);
      app.view.syncUnits(app.game, 0, 0); app.view.syncField(app.game, 0, 0); app.view.render(0, 0);
      await paint();
      return { frames: Math.ceil(Demo.defs[runId].duration * fps) + 1 };
    },
    async frame(i) {
      const app = G.App; const st = app.exportState; if (!st) return; const g = app.game; const target = i / st.fps;
      let guard = 0;
      while (g.t < target - 1e-9 && guard++ < 600) { const dt = Math.min(1 / st.fps, target - g.t); S.tick(g, dt); Demo.update(app, g, dt); }
      app.consumeEvents(g);
      app.view.syncUnits(g, 1 / st.fps, g.t); app.view.syncField(g, 1 / st.fps, g.t); FX.update(1 / st.fps, g.t); UI.update(1 / st.fps);
      app.view.render(1 / st.fps, g.t);
      await paint();
    },
    end() { const app = G.App; app.exportState = null; Demo.stop(app); app.toMenu(); }
  };
  function paint() { return new Promise(r => { requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 0))); }); }
  G.Demo = Demo;
})();
