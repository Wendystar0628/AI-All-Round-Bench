/* 动态路由塔防 · 实战演示：编排好的局面 + 可见的鼠标操作 + 镜头与字幕（在游戏本身的逻辑上实时演出） */
(function (g) {
  'use strict';
  var TD = g.TD, THREE = g.THREE;
  var D2R = Math.PI / 180;

  TD.DEMOS = [
    { id: 'demo-1', title: '分段取舍', map: 'intranet', mapName: '分段内网', dur: 20, seed: 9001,
      desc: '入口 A 的流量正经西边界节点涌入办公网段。把网闸拖到西边界节点，预览中 A 折向 DMZ 互联；确认后，办公网段的敌人掉头。',
      points: ['拖动网闸到西边界节点，拖动时预览各入口的新路线', '确认后节点隔离，A 的敌人掉头转向 DMZ 互联并与 B 汇流', '汇流后火力更集中，节点与阻挡塔的压力也更大'] },
    { id: 'demo-2', title: '旁路直通', map: 'backbone', mapName: '骨干流域', dur: 20, seed: 9002,
      desc: '洪峰来袭。洪泛团冲垮专线汇聚节点上的网闸，C、B 的路线改回原来的数据中心；玩家同时在 A 的路线上投下协议降级。',
      points: ['洪泛团离开路线，重击被隔离节点上的网闸', '网闸被冲垮，节点旁路直通，C、B 改回旧专线', '协议降级让 A 的路线降为旧协议：减速并使木马显形'] },
    { id: 'demo-3', title: '蛰影现身', map: 'airgap', mapName: '气隙深层', dur: 20, seed: 9003,
      desc: '第 16 波。蛰影进入破坏阶段，锁死前方一段运维环，各入口的路线重新收敛；玩家选中修复进程释放冗余切换。',
      points: ['预警后锁死西侧通道，A、B 改走东侧通道', '选中修复进程，释放「冗余切换」：护盾与解密', '东侧通道的防线稳住，两个核心此消彼长'] }
  ];

  function Demo(app, id) {
    this.app = app; this.world = app.world; this.ui = app.ui;
    this.def = TD.DEMOS.filter(function (d) { return d.id === id; })[0];
    this.t = 0; this.ai = 0; this.done = false; this.clickT = -9; this.dragObj = null; this.capIdx = -1;
    this.cur = []; this.acts = []; this.cams = []; this.caps = [];
    this.setup();
  }
  Demo.prototype.cell = function (x, z) { return this.sim.grid.idx(x, z); };
  Demo.prototype.place = function (type, x, z, deg) {
    var r = this.sim.place(type, this.cell(x, z), deg == null ? 0 : deg * D2R);
    if (!r.ok) throw new Error('演示布置失败 ' + type + '@' + x + ',' + z + '：' + r.reason);
    return r.tower;
  };
  Demo.prototype.stream = function (entry, type, t0, t1, gap, boss) {
    var sim = this.sim;
    for (var t = t0; t <= t1 + 1e-6; t += gap) sim.spawnQ.push({ t: Math.max(0, t), entry: entry, type: type, boss: boss });
  };
  /* 在路线第 index 格上预置一个敌人 */
  Demo.prototype.pre = function (entry, type, index, boss) {
    var sim = this.sim, rt = sim.routes[entry];
    var e = sim.spawnEnemy(entry, type, { atCell: rt.cells[Math.min(index, rt.cells.length - 2)], boss: boss });
    return e;
  };
  Demo.prototype.begin = function (wave) {
    var sim = this.sim;
    sim.wave = wave; sim.phase = 'wave'; sim.waveTime = 0; sim.autoStart = false;
    sim.compute = 5000; sim.intel = 300; // 布置预算，布置完成后各演示再设定展示用的资源
  };
  Demo.prototype.up = function (T, branch) {
    var r = this.sim.upgrade(T, branch);
    if (!r.ok) throw new Error('演示升级失败 ' + T.type + '：' + r.reason);
    return T;
  };
  Demo.prototype.commit = function () {
    this.sim.spawnQ.sort(function (a, b) { return a.t - b.t; });
    this.sim.events.length = 0;
  };

  Demo.prototype.setup = function () {
    var sim = this.sim = new TD.Sim(this.def.map, { seed: this.def.seed, autoStart: false });
    var w = this.world, self = this, ui = this.ui;
    // 起始镜头、光标、字幕与动作：各演示的编排都接在它们之后（按时间排序）
    this.cam(0, null, null, null, null, true);
    this.cur.push({ t: 0, at: function () { return { x: w.w * 0.62, y: w.h * 0.74 }; }, down: false, drag: false, tag: '' });
    this.caps.push({ t0: 0, t1: 0.01, text: '' });
    this.acts.push({ t: 0, fn: function () { } });
    this['setup_' + this.def.id.replace('-', '_')]();
    var byT = function (a, b) { return a.t - b.t; };
    this.cur.sort(byT); this.acts.sort(byT); this.cams.sort(byT);
    this.commit();
    w.loadMap(sim);
    ui.bind(sim, { demo: true });
  };
  Demo.prototype.cam = function (t, tgt, yaw, pitch, dist, follow) {
    var w = this.world;
    this.cams.push({ t: t, tgt: tgt, yaw: yaw, pitch: pitch, dist: dist, follow: follow });
  };
  Demo.prototype.at = function (t, fn) { this.acts.push({ t: t, fn: fn }); };
  Demo.prototype.cursorTo = function (t, fn, o) { this.cur.push(Object.assign({ t: t, at: fn }, o || {})); };
  Demo.prototype.cap = function (t0, t1, text) { this.caps.push({ t0: t0, t1: t1, text: text }); };
  Demo.prototype.cardPos = function (id) { var el = this.ui.cards[id].el, r = el.getBoundingClientRect(); return function () { var q = el.getBoundingClientRect(); return { x: q.left + q.width / 2, y: q.top + q.height / 2 }; }; };
  Demo.prototype.cellPos = function (x, z, dy) { var w = this.world, idx = this.cell(x, z); return function () { return w.cellScreen(idx, dy || 0); }; };
  Demo.prototype.click = function (t, fn) { this.at(t, function () { this.clickT = this.t; fn.call(this); }); };
  Demo.prototype.W = function (x, z) { return new THREE.Vector3(this.world.X(x), 0, this.world.Z(z)); };

  /* ───────────── 演示 1：分段取舍 ───────────── */
  Demo.prototype.setup_demo_1 = function () {
    var sim = this.sim, self = this, ui = this.ui, w = this.world;
    this.begin(6);
    // 布防：DMZ 接入、业务网段与办公汇聚
    this.place('interceptor', 7, 2, -90); this.place('interceptor', 13, 2, 180);
    this.place('sandbox', 10, 3); this.place('firewall', 12, 3);
    this.place('interceptor', 9, 6, 180); this.place('sandbox', 9, 7); this.place('firewall', 8, 8);
    this.place('repair', 7, 6); this.place('interceptor', 7, 8, 0);
    // 流量：A 经西边界节点进入办公网段，B 经 DMZ 互联进入业务网段
    this.pre('A', 'worm', 6); this.pre('A', 'worm', 5);
    this.stream('A', 'worm', 0.4, 10.4, 0.9);
    this.stream('A', 'trojan', 2.6, 8.6, 2.0);
    this.pre('B', 'worm', 5); this.pre('B', 'worm', 3);
    this.stream('B', 'worm', 0.2, 10.2, 1.5);
    this.stream('B', 'flood', 1.0, 1.0, 1); this.stream('B', 'ransom', 3.0, 3.0, 1);
    sim.compute = 240; sim.intel = 45;
    // 字幕
    this.cap(0, 3.6, '<b>实战演示 1 · 分段取舍</b>　入口 A「门户网站」的流量正经<b>西边界节点</b>涌入办公网段');
    this.cap(3.6, 6.4, '把<b>网闸</b>拖到西边界节点：预览中 A 折向 <b>DMZ 互联</b>，将与 B 汇流');
    this.cap(6.4, 9.2, '确认隔离：节点被截断，<b>办公网段的敌人掉头</b>，转向 DMZ 互联');
    this.cap(9.2, 14.6, 'A 与 B 在 DMZ 互联汇流：拦截器与沙箱集中火力，防火墙拦住蠕虫');
    this.cap(14.6, 18.2, '合流后的流量压向办公汇聚：火力更集中，<b>节点与阻挡塔的压力也更大</b>');
    this.cap(18.2, 20.1, '取舍：把两条流量并到一处集中防守，还是分散布防？');
    // 光标：移到网闸卡片 → 拖到西边界节点 → 停留预览 → 松开
    this.cursorTo(1.0, this.cardPos('gate'), { down: false, drag: false, tag: '' });
    this.at(1.7, function () { this.clickT = this.t; ui._arm({ kind: 'tower', id: 'gate' }, true); this.dragObj = { kind: 'tower', id: 'gate' }; });
    this.cursorTo(1.8, this.cardPos('gate'), { down: true, drag: true, tag: '拖动：网闸' });
    this.cursorTo(3.5, this.cellPos(2, 5, 0.2), { down: true, drag: true, tag: '拖动：网闸' });
    this.cursorTo(6.3, this.cellPos(2, 5, 0.2), { down: true, drag: true, tag: '预览：A 改走 DMZ 互联' });
    this.at(6.4, function () { this.dragObj = null; ui._drop({ kind: 'tower', id: 'gate' }, this.cell(2, 5), 0, 0); ui.hint(null); });
    this.cursorTo(6.5, this.cellPos(2, 5, 0.2), { down: false, drag: false, tag: '' });
    this.cursorTo(8.2, function () { return { x: w.w * 0.3, y: w.h * 0.36 }; }, { down: false, drag: false, tag: '' });
    this.cursorTo(19, function () { return { x: w.w * 0.3, y: w.h * 0.36 }; }, {});
    // 镜头：全景 → 跟随掉头的 A 流 → 汇流处 → 办公汇聚 → 回到全景
    this.cam(0, null, null, null, null, true);
    this.cam(5.6, null, null, null, null, true);
    this.cam(7.4, function () { return self.focusA(); }, -0.42, 0.86, 12.5, true);
    this.cam(11.0, function () { return self.focusA(); }, -0.2, 0.82, 12, true);
    this.cam(13.2, this.W(10.5, 3), 0.05, 0.8, 11.5, false);
    this.cam(15.6, this.W(8, 6.5), -0.35, 0.82, 11.5, false);
    this.cam(18.0, this.W(8, 6.5), -0.35, 0.82, 12.5, false);
    this.cam(19.8, null, null, null, null, true);
  };
  /* 跟随掉头的 A 流（从入口 A 沿 DMZ 接入向东） */
  Demo.prototype.focusA = function () {
    var sim = this.sim, best = null, bd = 1e9, a = sim.grid.entries[0];
    for (var i = 0; i < sim.enemies.length; i++) {
      var e = sim.enemies[i];
      if (e.dead || e.flying) continue;
      if (e.cell === a.idx || (e.z <= 2.6 && e.x < 13)) { var d = Math.abs(e.x - 7); if (d < bd) { bd = d; best = e; } }
    }
    if (!best) return this.W(7, 1.5);
    var x = TD.clamp(best.x, 3, 12), z = TD.clamp(best.z, 1, 3);
    return this.W(x, z + 0.6);
  };

  /* ───────────── 演示 2：旁路直通 ───────────── */
  Demo.prototype.setup_demo_2 = function () {
    var sim = this.sim, self = this, ui = this.ui, w = this.world;
    this.begin(6);
    // 隧道口与两座数据中心的布防
    var t1 = this.place('interceptor', 2, 4, 0), t2 = this.place('interceptor', 4, 4, 180), f1 = this.place('firewall', 3, 5);
    var s1 = this.place('sandbox', 2, 8), t3 = this.place('interceptor', 4, 8, 180), f2 = this.place('firewall', 3, 8); this.place('repair', 4, 7);
    var t4 = this.place('interceptor', 14, 8, 180), s2 = this.place('sandbox', 12, 8), f3 = this.place('firewall', 13, 8), t5 = this.place('interceptor', 16, 8, 180);
    // 第 7 波的布防：拦截器走「贯穿」；防火墙与沙箱保持 Lv.1，隧道南口那座也不升级，让防线看起来吃紧
    [t1, t2, t4, t5].forEach(function (T) { self.up(T, 'A'); });
    // 专线汇聚节点已被网闸隔离：C、B 被导向隧道，与 A 混编
    var gate = this.place('gate', 13, 4);
    gate.hp = gate.maxHp = 1500; // 足够撑到 7.4 秒：洪泛团的重击持续削减耐久，最后一下由脚本触发
    sim.compute = 300; sim.intel = 50;
    // 洪峰
    this.pre('A', 'worm', 3); this.pre('A', 'worm', 2); this.pre('A', 'trojan', 1);
    this.stream('A', 'worm', 0.3, 11.3, 1.3); this.stream('A', 'trojan', 1.5, 9.5, 2.0); this.stream('A', 'hotspot', 2.0, 10.0, 2.0);
    sim.spawnEnemy('C', 'flood', { atCell: this.cell(13, 3) }); sim.spawnEnemy('C', 'flood', { atCell: this.cell(12, 3) }); this.pre('C', 'worm', 1);
    this.stream('C', 'worm', 0.5, 10.5, 1.4); this.stream('C', 'flood', 4.5, 4.5, 1);
    this.pre('B', 'flood', 4); this.pre('B', 'worm', 3); this.pre('B', 'worm', 2);
    this.stream('B', 'worm', 0.6, 10.6, 1.4); this.stream('B', 'ransom', 2.5, 2.5, 1); this.stream('B', 'flood', 5.0, 5.0, 1);
    this.cap(0, 3.4, '<b>实战演示 2 · 旁路直通</b>　洪峰来袭：网闸隔离了专线汇聚节点，C、B 被导向隧道与 A 混编');
    this.cap(3.4, 7.6, '<b>洪泛团</b>离开行进路线，重击被隔离节点上的网闸');
    this.cap(7.6, 11.2, '网闸被冲垮：节点<b>旁路直通</b>，C、B 的路线改回旧专线 → 数据中心 Y');
    this.cap(11.2, 16.6, '同时在 A 的路线上投下<b>协议降级</b>：链路降为旧协议，敌人减速、木马显形');
    this.cap(16.6, 20.1, '同一片战场上，隔离与直通改变着每一波流量的去向');
    // 关键事件：洪泛团冲垮网闸（到点直接触发，之后的改道由游戏逻辑实时演出）
    this.at(7.4, function () {
      var f = null;
      for (var i = 0; i < sim.enemies.length; i++) if (sim.enemies[i].type === 'flood' && sim.enemies[i].intent === 'siege') { f = sim.enemies[i]; break; }
      if (gate.hp > 0) { if (f) sim.damageTower(gate, 9999, f, 'strike'); else sim.destroyTower(gate, 'destroyed'); }
    });
    // 光标：点击协议降级 → 移到隧道南口 → 确认
    this.cursorTo(0.5, function () { return { x: w.w * 0.8, y: w.h * 0.7 }; }, {});
    this.cursorTo(9.6, function () { return { x: w.w * 0.8, y: w.h * 0.7 }; }, {});
    this.cursorTo(10.6, this.cardPos('downgrade'), { down: false, drag: false, tag: '' });
    this.click(10.8, function () { ui._arm({ kind: 'item', id: 'downgrade' }); });
    this.cursorTo(10.9, this.cardPos('downgrade'), { down: false, drag: false, tag: '选择：协议降级' });
    this.cursorTo(12.2, this.cellPos(3, 8, 0.1), { down: false, drag: false, tag: '选择：协议降级' });
    this.cursorTo(13.4, this.cellPos(3, 8, 0.1), { down: false, drag: false, tag: '预览：减速 + 显形' });
    this.click(13.5, function () { var p = this.cellPos(3, 8, 0.1)(); ui._drop({ kind: 'item', id: 'downgrade' }, this.cell(3, 8), p.x, p.y); ui.hint(null); });
    this.cursorTo(14.6, function () { return { x: w.w * 0.5, y: w.h * 0.5 }; }, { down: false, drag: false, tag: '' });
    // 镜头
    this.cam(0, null, null, null, null, true);
    this.cam(2.6, null, null, null, null, true);
    this.cam(4.2, this.W(13, 3.2), 0.25, 0.78, 10.5, false);
    this.cam(7.6, this.W(13, 3.2), 0.25, 0.78, 10.5, false);
    this.cam(9.4, this.W(9, 5), 0.1, 0.9, 19, false);
    this.cam(11.0, this.W(9, 5), 0.1, 0.9, 19, false);
    this.cam(12.8, this.W(3.4, 7), -0.45, 0.8, 11.5, false);
    this.cam(17.0, this.W(3.4, 7), -0.4, 0.82, 12, false);
    this.cam(19.8, null, null, null, null, true);
  };

  /* ───────────── 演示 3：蛰影现身 ───────────── */
  Demo.prototype.setup_demo_3 = function () {
    var sim = this.sim, self = this, ui = this.ui, w = this.world;
    this.begin(15);
    // 西侧通道与东侧通道的布防
    this.place('interceptor', 3, 4, 0); this.place('sandbox', 3, 5); this.place('interceptor', 3, 8, 0);
    var e1 = this.place('interceptor', 14, 2, 90), s1 = this.place('sandbox', 15, 4), e2 = this.place('interceptor', 15, 5, 180);
    var f1 = this.place('firewall', 14, 7), e3 = this.place('interceptor', 15, 8, 180), f2 = this.place('firewall', 14, 8);
    var rep = this.place('repair', 15, 7);
    // 第 16 波的东侧通道：拦截器走「贯穿」，沙箱、防火墙与修复进程升到 Lv.2；西侧仍是 Lv.1，被锁死后闲置
    [e1, e2, e3].forEach(function (T) { self.up(T, 'A'); });
    [s1, f1, f2, rep].forEach(function (T) { self.up(T); });
    // 编排：把这一波的血量倍率定在终局与中期之间，让东侧防线在 20 秒内险守而不是崩溃
    sim.hpScale = function () { return 2.6; };
    sim.compute = 320; sim.intel = 70;
    // 蛰影：破坏阶段，沿运维环北段向西北角行进
    var boss = sim.spawnEnemy('B', 'boss', { boss: 'zheying', atCell: this.cell(6, 3) });
    boss.hp = Math.round(boss.maxHp * 0.3);
    sim.setBossPhase(boss, 2); sim.setBossPhase(boss, 3);
    this.boss = boss;
    // 流量
    this.pre('A', 'worm', 3); this.pre('A', 'worm', 2); this.stream('A', 'worm', 0.5, 10.5, 1.7);
    this.pre('B', 'worm', 4); this.stream('B', 'worm', 0.4, 9.4, 1.9); this.stream('B', 'ransom', 3.0, 6.0, 3.0); this.stream('B', 'trojan', 5.0, 9.0, 2.0);
    this.pre('C', 'worm', 5); this.pre('C', 'worm', 3); this.stream('C', 'worm', 0.3, 10.3, 1.7); this.stream('C', 'trojan', 2.0, 8.0, 3.0); this.stream('C', 'flood', 3.5, 3.5, 1); this.stream('C', 'packer', 5.5, 5.5, 1);
    this.cap(0, 1.6, '<b>实战演示 3 · 蛰影现身</b>　第 16 波：蛰影进入<b>破坏</b>阶段，沿运维环逼近西侧通道');
    this.cap(1.6, 4.6, '预警：蛰影即将<b>锁死前方一段运维环</b>（西侧通道）');
    this.cap(4.6, 10.4, '运维环被锁死：各入口的路线<b>重新收敛</b>到东侧通道 → 安全联锁核心 Y');
    this.cap(10.4, 15.4, '选中<b>修复进程</b>，释放「冗余切换」：附近友塔获得护盾并解除加密');
    this.cap(15.4, 20.1, '东侧通道的防线稳住了——而两个核心的防守始终相互牵制');
    // 光标：选中修复进程 → 点击技能按钮
    this.cursorTo(0.5, function () { return { x: w.w * 0.7, y: w.h * 0.72 }; }, {});
    this.cursorTo(9.6, function () { return { x: w.w * 0.7, y: w.h * 0.72 }; }, {});
    this.cursorTo(10.8, this.cellPos(15, 7, 0.5), { down: false, drag: false, tag: '' });
    this.click(11.0, function () { ui._select({ type: 'tower', ref: rep }); });
    this.cursorTo(12.4, function () { var b = document.querySelector('#if-acts [data-act="skill"]'); if (!b) return { x: w.w * 0.8, y: w.h * 0.6 }; var r = b.getBoundingClientRect(); return { x: r.left + r.width * 0.4, y: r.top + r.height / 2 }; }, { down: false, drag: false, tag: '' });
    this.click(13.0, function () { var b = document.querySelector('#if-acts [data-act="skill"]'); if (b) { b.classList.add('primary'); setTimeout(function () { b.classList.remove('primary'); }, 600); } ui._act('skill'); });
    this.cursorTo(14.4, function () { return { x: w.w * 0.72, y: w.h * 0.5 }; }, { down: false, drag: false, tag: '' });
    // 镜头
    this.cam(0, null, null, null, null, true);
    this.cam(2.2, null, null, null, null, true);
    this.cam(3.8, this.W(5.5, 4.5), -0.35, 0.84, 13, false);
    this.cam(6.8, this.W(5.5, 4.5), -0.35, 0.84, 13, false);
    this.cam(8.6, this.W(9, 5.5), 0.0, 0.92, 21, false);
    this.cam(10.4, this.W(9, 5.5), 0.0, 0.92, 21, false);
    this.cam(12.0, this.W(13.2, 5.6), 0.35, 0.8, 11.5, false);
    this.cam(17.2, this.W(13.2, 5.8), 0.3, 0.82, 12, false);
    this.cam(19.8, null, null, null, null, true);
  };

  /* ───────────── 每帧 ───────────── */
  Demo.prototype.update = function (dt) {
    var w = this.world, ui = this.ui, rig = w.rig, t = (this.t += dt), i, self = this;
    while (this.ai < this.acts.length && this.acts[this.ai].t <= t + 1e-6) this.acts[this.ai++].fn.call(this);
    // 光标
    var k = this.cur, a = k[0], b = k[0];
    for (i = 0; i < k.length; i++) { if (k[i].t <= t) { a = k[i]; b = k[Math.min(i + 1, k.length - 1)]; } }
    var u = b.t > a.t ? TD.clamp((t - a.t) / (b.t - a.t), 0, 1) : 1, e = TD.easeInOut(u);
    var pa = a.at(), pb = b.at();
    var cx = pa.x + (pb.x - pa.x) * e, cy = pa.y + (pb.y - pa.y) * e;
    var down = (a.down && b.down) || (t - this.clickT < 0.2);
    ui.cursor({ x: cx, y: cy, down: down, drag: a.drag && b.drag, tag: (u < 0.5 ? a.tag : b.tag) || '' });
    var hov = this.dragObj || ui.armed;
    if (hov) { var pk = w.pick(cx, cy); ui._hover(hov, pk.idx, cx, cy); }
    // 镜头
    var c = this.cams, ca = c[0], cb = c[0];
    for (i = 0; i < c.length; i++) { if (c[i].t <= t) { ca = c[i]; cb = c[Math.min(i + 1, c.length - 1)]; } }
    var v = cb.t > ca.t ? TD.easeInOut(TD.clamp((t - ca.t) / (cb.t - ca.t), 0, 1)) : 1;
    var def = rig.def, ta = ca.tgt ? (typeof ca.tgt === 'function' ? ca.tgt() : ca.tgt) : def.target, tb = cb.tgt ? (typeof cb.tgt === 'function' ? cb.tgt() : cb.tgt) : def.target;
    var tgt = ta.clone().lerp(tb, v);
    var lerp = function (x, y) { return x == null || y == null ? (v < 0.5 ? x : y) : x + (y - x) * v; };
    var yaw = lerp(ca.yaw == null ? def.yaw : ca.yaw, cb.yaw == null ? def.yaw : cb.yaw);
    var pitch = lerp(ca.pitch == null ? def.pitch : ca.pitch, cb.pitch == null ? def.pitch : cb.pitch);
    var dist = lerp(ca.dist == null ? def.dist : ca.dist, cb.dist == null ? def.dist : cb.dist);
    var fo = v < 0.5 ? ca.follow : cb.follow;
    if (fo) { var fp = (v < 0.5 ? ca : cb), ft = typeof fp.tgt === 'function' ? fp.tgt() : null; if (ft) tgt.lerp(ft, 0.85); }
    rig.k = 3.2; rig.set({ target: tgt, yaw: yaw, pitch: pitch, dist: dist });
    // 字幕
    var cap = null;
    for (i = 0; i < this.caps.length; i++) if (t >= this.caps[i].t0 && t < this.caps[i].t1) cap = this.caps[i];
    if (cap && this.capIdx !== this.caps.indexOf(cap)) { this.capIdx = this.caps.indexOf(cap); ui.caption(cap.text); }
    if (t >= this.def.dur && !this.done) { this.done = true; if (this.onEnd) this.onEnd(); }
  };

  TD.Demo = Demo;
})(window);
