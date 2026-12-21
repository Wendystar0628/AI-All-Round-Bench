/* 动态路由塔防 · 界面：顶栏、流量预报、待部署栏、选中面板、菜单、图鉴、结算 */
(function (g) {
  'use strict';
  var TD = g.TD, icon = TD.icon, esc = TD.esc;
  function $(id) { return document.getElementById(id); }
  function costHtml(c, i) {
    var h = '';
    if (c) h += '<span class="c-c">' + icon('compute') + c + '</span>';
    if (i) h += '<span class="c-i">' + icon('intel') + i + '</span>';
    return h;
  }
  var GROUPS = [['阻挡', ['firewall', 'honeypot', 'gate']], ['远程', ['interceptor']], ['检测 / 范围', ['sandbox']], ['支援', ['repair']], ['道具', ['isolator', 'downgrade', 'restore']]];
  var PLACE = { firewall: '链路 / 节点', honeypot: '仅链路', gate: '仅节点', interceptor: '平台 · 设定朝向', sandbox: '平台', repair: '平台', isolator: '直通节点', downgrade: '链路区域', restore: '一座塔' };
  var TKEY = { firewall: '1', honeypot: '2', gate: '3', interceptor: '4', sandbox: '5', repair: '6', isolator: '7', downgrade: '8', restore: '9' };
  var STATE_NAMES = { link: '链路', old: '旧链路', platform: '设备平台', node: '交换节点', entry: '入口', exit: '出口', obstacle: '障碍', 'void': '空地' };

  function UI(app) {
    this.app = app; this.world = app.world;
    this.sim = null; this.armed = null; this.drag = null; this.facing = null; this.sel = null;
    this.nav = []; this.cards = {}; this.infoKey = ''; this.infoSel = null; this.infoT = 0;
    this.logLines = []; this.lastWaveKey = ''; this.demo = false; this.cursorEl = $('cursor');
    this._build();
  }

  UI.prototype._build = function () {
    var self = this, i;
    $('btn-pause').innerHTML = icon('pause'); $('btn-mute').innerHTML = icon('sound');
    $('res-c').querySelector('.ic').outerHTML = icon('compute'); $('res-i').querySelector('.ic').outerHTML = icon('intel');
    // 待部署栏
    var html = '', key = 1;
    GROUPS.forEach(function (grp, gi) {
      html += '<div class="grp"><label>' + grp[0] + '</label><div>';
      grp[1].forEach(function (id) {
        var isT = !!TD.TOWERS[id], def = isT ? TD.TOWERS[id] : TD.ITEMS[id];
        html += '<div class="card' + (isT ? '' : ' item') + '" data-id="' + id + '" data-kind="' + (isT ? 'tower' : 'item') + '" style="--c:' + def.color + '">' +
          '<span class="key">' + TKEY[id] + '</span>' + icon(id) + '<span class="nm">' + def.name + '</span><span class="rl">' + PLACE[id] + '</span>' +
          '<div class="cost">' + costHtml(isT ? def.cost.c : (def.res === 'c' ? def.cost : 0), isT ? def.cost.i : (def.res === 'i' ? def.cost : 0)) + '</div><div class="cool"></div></div>';
        self.cards[id] = { el: null, def: def, isT: isT };
      });
      html += '</div></div>' + (gi < GROUPS.length - 1 ? '<div class="sep"></div>' : '');
    });
    $('cards').innerHTML = html;
    Object.keys(this.cards).forEach(function (id) { self.cards[id].el = $('cards').querySelector('[data-id="' + id + '"]'); });
    // 卡片交互
    $('cards').addEventListener('mousedown', function (e) {
      var el = e.target.closest('.card'); if (!el || e.button !== 0 || self.demo) return;
      e.preventDefault();
      self.app.audio.init(); self.app.audio.sfx('click');
      self._arm({ kind: el.dataset.kind, id: el.dataset.id }, true);
    });
    $('cards').addEventListener('mouseover', function (e) { var el = e.target.closest('.card'); if (el && !self.drag) self._cardTip(el); });
    $('cards').addEventListener('mouseout', function () { if (!self.drag) self._tip(null); });
    // 顶栏
    $('btn-pause').onclick = function () { self.app.togglePause(); };
    Array.prototype.forEach.call(document.querySelectorAll('.spd'), function (b) { b.onclick = function () { self.app.setSpeed(+b.dataset.s); }; });
    $('btn-view').onclick = function () { self.world.rig.reset(false); };
    $('btn-codex').onclick = function () { self.openCodex('towers'); };
    $('btn-mute').onclick = function () { self.app.toggleMute(); };
    $('btn-menu').onclick = function () { self.app.openPause(); };
    $('btn-wave').onclick = function () { self.app.startWave(); };
    $('btn-exit-demo').onclick = function () { self.app.exitDemo(); };
    // 画布交互
    var view = $('view');
    document.addEventListener('mousemove', function (e) { self._move(e.clientX, e.clientY, e); });
    document.addEventListener('mouseup', function (e) { if (e.button === 0) self._up(e.clientX, e.clientY); });
    view.addEventListener('mousedown', function (e) { if (e.button === 2) { self._cancel(); e.preventDefault(); } });
    view.addEventListener('click', function (e) { if (e.button === 0 && !self.demo) self._click(e.clientX, e.clientY); });
    view.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    document.addEventListener('keydown', function (e) { self._key(e); });
    // 信息面板按钮
    $('info').addEventListener('click', function (e) { var b = e.target.closest('[data-act]'); if (b && !b.classList.contains('off')) { self.app.audio.init(); self._act(b.dataset.act, b.dataset.arg); } });
    // 菜单
    Array.prototype.forEach.call(document.querySelectorAll('[data-go]'), function (b) { b.onclick = function () { self.app.audio.init(); self.app.audio.sfx('open'); self.go(b.dataset.go); }; });
    Array.prototype.forEach.call(document.querySelectorAll('[data-back]'), function (b) { b.onclick = function () { self.app.audio.sfx('click'); self.back(); }; });
    $('pz-resume').onclick = function () { self.app.closePause(); };
    $('pz-restart').onclick = function () { self.app.restart(); };
    $('pz-levels').onclick = function () { self.app.toLevels(); };
    $('pz-codex').onclick = function () { self.openCodex('towers'); };
    $('pz-help').onclick = function () { self.go('help'); };
    $('pz-settings').onclick = function () { self.go('settings'); };
    $('rp-restart').onclick = function () { self.app.restart(); };
    $('rp-levels').onclick = function () { self.app.toLevels(); };
    $('rp-menu').onclick = function () { self.app.toMenu(); };
    this._buildLevels(); this._buildDemos(); this._buildCodex(); this._buildHelp(); this._buildSettings();
  };

  /* ───────────── 导航 ───────────── */
  UI.prototype.show = function (name) {
    Array.prototype.forEach.call(document.querySelectorAll('.screen'), function (s) { s.classList.toggle('on', s.id === 'scr-' + name); });
    this.current = name;
  };
  UI.prototype.go = function (name) { if (this.current && this.current !== name) this.nav.push(this.current); this.show(name); };
  UI.prototype.back = function () { var p = this.nav.pop(); this.show(p || (this.app.sim && !this.app.inMenu ? 'pause' : 'menu')); if (!p && this.app.inMenu) this.show('menu'); };
  UI.prototype.openCodex = function (tab) { this.codexTab = tab || this.codexTab; this._renderCodex(); this.go('codex'); };
  UI.prototype._syncTop = function () {
    var p = $('btn-pause');
    if (p._p !== this.app.paused) { p._p = this.app.paused; p.innerHTML = icon(this.app.paused ? 'play' : 'pause'); p.classList.toggle('on', this.app.paused); }
    Array.prototype.forEach.call(document.querySelectorAll('.spd'), function (b) { b.classList.toggle('on', +b.dataset.s === this.app.speed); }, this);
  };
  UI.prototype.setHud = function (on) { $('hud').classList.toggle('hidden', !on); this._insets(); };
  UI.prototype._insets = function () {
    var rem = parseFloat(getComputedStyle(document.documentElement).fontSize), w = window.innerWidth, h = window.innerHeight;
    var ins = this.demo ? { left: 0.6 * rem, right: 22.4 * rem, top: 4.4 * rem, bottom: 10.4 * rem } : { left: 18.6 * rem, right: 22.4 * rem, top: 4.6 * rem, bottom: 10.6 * rem };
    if (!this.app.inMenu) this.world.setInsets(ins);
  };

  /* ───────────── 关卡 / 演示 / 图鉴 / 说明 / 设置 ───────────── */
  UI.prototype._mapThumb = function (canvas, map) {
    var sim = new TD.Sim(map.id), grid = sim.grid, W = grid.W, H = grid.H;
    canvas.width = 760; canvas.height = 480;
    var x = canvas.getContext('2d'), s = Math.min(760 / (W + 1), 480 / (H + 1)), ox = (760 - W * s) / 2, oy = (480 - H * s) / 2;
    var bg = x.createLinearGradient(0, 0, 0, 480); bg.addColorStop(0, '#07131b'); bg.addColorStop(1, '#03080c');
    x.fillStyle = bg; x.fillRect(0, 0, 760, 480);
    var pal = map.palette, hex = function (n) { return '#' + n.toString(16).padStart(6, '0'); };
    x.strokeStyle = hex(pal.layer); x.globalAlpha = 0.25; x.lineWidth = 1;
    for (var gx = 0; gx <= W; gx++) { x.beginPath(); x.moveTo(ox + gx * s, oy); x.lineTo(ox + gx * s, oy + H * s); x.stroke(); }
    for (var gz = 0; gz <= H; gz++) { x.beginPath(); x.moveTo(ox, oy + gz * s); x.lineTo(ox + W * s, oy + gz * s); x.stroke(); }
    x.globalAlpha = 1;
    for (var i = 0; i < grid.N; i++) {
      var c = grid.cells[i], px = ox + c.x * s, pz = oy + c.z * s;
      if (c.type === 'void') continue;
      if (c.type === 'link' || c.type === 'entry' || c.type === 'exit' || c.type === 'node') { x.fillStyle = c.type === 'node' ? '#12303c' : '#0e2632'; x.fillRect(px - s / 2 + 1, pz - s / 2 + 1, s - 2, s - 2); }
      else if (c.type === 'old') { x.fillStyle = '#3a2412'; x.fillRect(px - s / 2 + 1, pz - s / 2 + 1, s - 2, s - 2); x.strokeStyle = 'rgba(255,160,80,.5)'; x.lineWidth = 1.5; x.beginPath(); x.moveTo(px - s / 2 + 3, pz + s / 2 - 3); x.lineTo(px + s / 2 - 3, pz - s / 2 + 3); x.stroke(); }
      else if (c.type === 'platform') { x.fillStyle = '#22323e'; x.fillRect(px - s * 0.32, pz - s * 0.32, s * 0.64, s * 0.64); x.strokeStyle = hex(pal.glow); x.globalAlpha = 0.6; x.lineWidth = 1; x.strokeRect(px - s * 0.32, pz - s * 0.32, s * 0.64, s * 0.64); x.globalAlpha = 1; }
      else if (c.type === 'obstacle') { x.fillStyle = c.variant === 'F' ? 'rgba(120,110,255,.22)' : (c.variant === 'G' ? 'rgba(255,120,60,.14)' : '#16212b'); x.fillRect(px - s / 2 + 2, pz - s / 2 + 2, s - 4, s - 4); if (c.variant === 'D') { x.fillStyle = hex(pal.glow); x.globalAlpha = 0.5; x.fillRect(px - 2, pz - s * 0.25, 4, 3); x.fillRect(px - 2, pz + s * 0.1, 4, 3); x.globalAlpha = 1; } }
    }
    var off = { A: -3, B: 0, C: 3 };
    Object.keys(sim.routes).forEach(function (id) {
      var cells = sim.routes[id].cells; x.strokeStyle = TD.ENTRY_CSS[id]; x.lineWidth = 3; x.lineJoin = 'round'; x.globalAlpha = 0.9; x.beginPath();
      cells.forEach(function (ci, k) { var c = grid.cells[ci], px = ox + c.x * s + off[id], pz = oy + c.z * s + off[id]; if (k) x.lineTo(px, pz); else x.moveTo(px, pz); });
      x.stroke(); x.globalAlpha = 1;
    });
    grid.nodes.forEach(function (n) { x.fillStyle = '#07131b'; x.strokeStyle = '#7dffb0'; x.lineWidth = 2; x.beginPath(); x.arc(ox + n.x * s, oy + n.z * s, s * 0.3, 0, 7); x.fill(); x.stroke(); });
    grid.entries.forEach(function (en) { x.fillStyle = TD.ENTRY_CSS[en.id]; x.beginPath(); x.arc(ox + en.x * s, oy + en.z * s, s * 0.36, 0, 7); x.fill(); x.fillStyle = '#02141c'; x.font = 'bold ' + (s * 0.5) + 'px Consolas,monospace'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(en.id, ox + en.x * s, oy + en.z * s + 1); });
    grid.exits.forEach(function (ex) { x.fillStyle = '#7dffb0'; x.fillRect(ox + ex.x * s - s * 0.34, oy + ex.z * s - s * 0.34, s * 0.68, s * 0.68); x.fillStyle = '#02141c'; x.font = 'bold ' + (s * 0.5) + 'px Consolas,monospace'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(ex.id, ox + ex.x * s, oy + ex.z * s + 1); });
  };
  UI.prototype._buildLevels = function () {
    var self = this, h = '';
    TD.MAPS.forEach(function (m, i) {
      h += '<div class="lv"><canvas id="th' + i + '"></canvas><div class="bd"><h3>' + m.name + '<small>　' + m.kind + ' · ' + m.waves + ' 波</small></h3><p>' + m.desc + '</p><ul>' + m.tips.map(function (t) { return '<li>' + t + '</li>'; }).join('') + '</ul><div class="think"><b>布防思路　</b>' + m.think + '</div><button class="btn primary" data-lv="' + m.id + '">进入作战</button></div></div>';
    });
    $('level-list').innerHTML = h;
    TD.MAPS.forEach(function (m, i) { self._mapThumb($('th' + i), m); });
    $('level-list').addEventListener('click', function (e) { var b = e.target.closest('[data-lv]'); if (b) { self.app.audio.init(); self.app.audio.sfx('open'); self.app.startLevel(b.dataset.lv); } });
  };
  UI.prototype._buildDemos = function () {
    var self = this, h = '';
    (TD.DEMOS || []).forEach(function (d) {
      h += '<div class="lv"><canvas id="dm' + d.id + '"></canvas><div class="bd"><h3>' + d.title + '<small>　' + d.mapName + ' · ' + d.dur + ' 秒</small></h3><p>' + d.desc + '</p><ul>' + d.points.map(function (t) { return '<li>' + t + '</li>'; }).join('') + '</ul><button class="btn primary" data-dm="' + d.id + '">观看演示</button></div></div>';
    });
    $('demo-list').innerHTML = h;
    (TD.DEMOS || []).forEach(function (d, i) { var c = $('dm' + d.id); if (c) UI.prototype._mapThumb(c, TD.MAP_BY_ID[d.map]); });
    $('demo-list').addEventListener('click', function (e) { var b = e.target.closest('[data-dm]'); if (b) { self.app.audio.init(); self.app.audio.sfx('open'); self.app.startDemo(b.dataset.dm); } });
  };
  UI.prototype._buildCodex = function () {
    var self = this;
    var tabs = [['towers', '设备手册'], ['enemies', '威胁档案'], ['items', '道具'], ['status', '状态'], ['terrain', '地形与规则']];
    $('codex-tabs').innerHTML = tabs.map(function (t) { return '<button data-tab="' + t[0] + '">' + t[1] + '</button>'; }).join('');
    $('codex-tabs').addEventListener('click', function (e) { var b = e.target.closest('[data-tab]'); if (b) { self.codexTab = b.dataset.tab; self.app.audio.sfx('click'); self._renderCodex(); } });
  };
  UI.prototype._renderCodex = function () {
    var tab = this.codexTab, h = '', self = this;
    Array.prototype.forEach.call($('codex-tabs').children, function (b) { b.classList.toggle('on', b.dataset.tab === tab); });
    function card(ic, color, title, sub, body) { return '<div class="cx"><span class="ic" style="color:' + color + '">' + TD.Icons[ic] + '</span><div>' + title + sub + body + '</div></div>'; }
    if (tab === 'towers') {
      TD.TOWER_ORDER.forEach(function (id) {
        var d = TD.TOWERS[id], L = d.levels;
        var body = '<p>' + d.desc + '</p><p><b>部署位置　</b>' + PLACE[id] + '　<b>造价　</b>' + d.cost.c + ' 算力' + (d.cost.i ? ' + ' + d.cost.i + ' 情报' : '') + '</p>';
        if (d.branches) {
          body += '<p><b>Lv.1　</b>' + L[0].name + '：耐久 ' + L[0].hp + (L[0].range ? '，范围 ' + L[0].range : '') + (L[0].dmg ? '，伤害 ' + L[0].dmg + ' / ' + L[0].cd + ' 秒' : '') + (L[0].cap ? '，阻挡容量 ' + L[0].cap : '') + (L[0].taunt ? '，吸引范围 ' + L[0].taunt : '') + (L[0].heal ? '，治疗 ' + L[0].heal + ' / 秒' : '') + '</p>';
          Object.keys(d.branches).forEach(function (k) { var b = d.branches[k]; body += '<p class="br"><b>Lv.2 分支「' + b.name + '」</b>（' + b.cost.c + ' 算力 + ' + b.cost.i + ' 情报，二选一）：' + b.desc + '</p>'; });
        } else {
          var A = L[0];
          body += '<p><b>Lv.1　</b>' + A.name + '：耐久 ' + A.hp + (A.cap ? '，阻挡容量 ' + A.cap : '') + (A.dmg ? (A.hits ? '，还击 ' + A.dmg + '×' + A.hits + ' / ' + A.cd + ' 秒' : '，伤害 ' + A.dmg + ' / ' + A.cd + ' 秒') : '') + (A.range ? '，范围 ' + A.range : '') + (A.taunt ? '，吸引范围 ' + A.taunt : '') + (A.heal ? '，治疗 ' + A.heal + ' / 秒' : '') + (A.thorns ? '，反震 ' + A.thorns : '') + (A.bonus ? '，对显形目标 +' + Math.round(A.bonus * 100) + '%' : '') + '</p>';
          body += '<p><b>Lv.2　</b>' + L[1].name + '（' + d.up.c + ' 算力' + (d.up.i ? ' + ' + d.up.i + ' 情报' : '') + '）：' + d.lv2 + '</p>';
        }
        if (d.skill) body += '<p class="sk"><b>主动技能「' + d.skill.name + '」</b>（冷却 ' + d.skill.cd + ' 秒）：' + d.skill.desc + '</p>';
        h += card(id, d.color, '<h4>' + d.name + '<span class="tag">' + d.role + '</span><small>' + d.brief + '</small></h4>', '', body);
      });
    } else if (tab === 'enemies') {
      TD.ENEMY_ORDER.forEach(function (id) {
        var d = TD.ENEMIES[id];
        var st = '<p><b>生命　</b>' + d.hp + '（随波次成长）　<b>速度　</b>' + d.speed + ' 格/秒　<b>占阻挡　</b>' + d.block + '　<b>突破损失　</b>' + d.leak + ' 完整度</p><p><b>回收　</b>' + d.rewardC + ' 算力' + (d.rewardI ? ' + ' + d.rewardI + ' 情报（重点威胁）' : '') + '</p>';
        h += card(id, d.color, '<h4>' + d.name + '<small>' + d.brief + '</small></h4>', '', '<p>' + d.desc + '</p>' + st);
      });
      Object.keys(TD.BOSSES).forEach(function (id) {
        var d = TD.BOSSES[id];
        h += card(id, '#ff5a8a', '<h4>' + d.name + '<span class="tag" style="color:#ff8fa8;border-color:#ff5a8a">BOSS</span><small>' + d.brief + '</small></h4>', '', '<p>' + d.desc + '</p>' + d.skills.map(function (s) { return '<p class="br"><b>' + s.name + '　</b>' + s.desc + '</p>'; }).join('') + '<p><b>生命　</b>' + d.hp + '　<b>速度　</b>' + d.speed + ' 格/秒　<b>突破损失　</b>' + d.leak + ' 完整度</p>');
      });
    } else if (tab === 'items') {
      TD.ITEM_ORDER.forEach(function (id) {
        var d = TD.ITEMS[id];
        h += card(id, d.color, '<h4>' + d.name + '<span class="tag">道具</span><small>' + d.target + '</small></h4>', '', '<p>' + d.desc + '</p><p><b>消耗　</b>' + d.cost + (d.res === 'i' ? ' 情报' : ' 算力') + '　<b>冷却　</b>' + d.cd + ' 秒' + (d.dur ? '　<b>持续　</b>' + d.dur + ' 秒' : '') + (d.hp ? '　<b>耐久　</b>' + d.hp : '') + '</p><p>投放前会在场上显示影响范围；确认前按 Esc 或右键取消。</p>');
      });
      h += card('route', '#3fe3ff', '<h4>改道与保持连通<small>任何通行变化都不能封死入口或敌人</small></h4>', '', '<p>节点被隔离后截断道路；塔被摧毁、撤下或隔离器失效后，设备旁路直通，道路重新打开。通行或通行速度变化时，各入口的路线同步更新，场上受地形约束的敌人从当前位置重新寻路。</p><p>确认改变路线的操作前，可以预览各入口的新路线（虚线闪烁的路线为改道后的路线）。会封死某个入口或场上敌人的操作不能完成，也不消耗资源，场上会标出被封死的位置。</p><p>节点恢复直通后有 ' + TD.Sim.ISO_CD + ' 秒的再次隔离间隔。隔离消耗情报，撤下只返还 ' + Math.round(TD.Sim.SELL * 100) + '% 算力，塔被摧毁不退款。</p>');
    } else if (tab === 'status') {
      TD.STATUSES.forEach(function (s) { h += card(s.icon, s.id === 'encrypt' || s.id === 'jam' ? '#ff6a7a' : (s.id === 'isolate' || s.id === 'cooldown' ? '#ffb23e' : '#7fe8ff'), '<h4>' + s.name + '</h4>', '', '<p>' + s.desc + '</p>'); });
    } else {
      var col = { link: '#3fe3ff', platform: '#93a8ba', node: '#7dffb0', old: '#ff9a3c', obstacle: '#ff7a5a', entry: '#3fe3ff', exit: '#7dffb0' };
      var ic = { link: 'route', platform: 'sandbox', node: 'gate', old: 'slow', obstacle: 'lock', entry: 'wave', exit: 'integrity' };
      TD.TERRAINS.forEach(function (t) { h += card(ic[t.id], col[t.id], '<h4>' + t.name + '</h4>', '', '<p>' + t.desc + '</p>'); });
      h += card('intel', '#b98cff', '<h4>资源<small>两种资源不能互换</small></h4>', '', '<p><b>算力　</b>随游戏进程增长（波次进行中每秒 +' + 2.6 + '）、消灭敌人回收、每波结算发放；用于部署与升级塔、道具「备份还原」。</p><p><b>情报　</b>通过波次（每波 +10）、消灭重点威胁（洪泛团、木马、勒索者、加壳器）和在交战中持续守住隔离节点（每个每 ' + TD.Sim.HOLD_T + ' 秒 +1）获得；用于隔离节点（网闸、应急隔离器）、选择升级分支与情报道具（协议降级）。</p>');
      h += card('wave', '#ffb23e', '<h4>波次与胜负<small>撑过全部波次即胜利</small></h4>', '', '<p>每张图的最后一波是 Boss。敌人到达出口时中枢完整度下降，归零即失败。战斗中可以部署、升级、撤下塔，释放技能和使用道具；可以暂停和加速（1× / 2× / 3×），暂停与加速统一作用于整场战斗。</p>');
    }
    $('codex-body').innerHTML = '<div class="cx-grid">' + h + '</div>';
  };
  UI.prototype._buildHelp = function () {
    $('help-body').innerHTML = '<div class="help">' +
      '<h3>镜头</h3><table><tr><td>中键拖动</td><td>环绕视角</td></tr><tr><td>Shift + 中键拖动</td><td>平移视角</td></tr><tr><td>滚轮</td><td>缩放</td></tr><tr><td>R / 「视角复位」</td><td>回到默认视角（默认视角下整张地图完整可见）</td></tr><tr><td>方向键</td><td>环绕　　WASD 平移　　+ / - 缩放</td></tr></table><p>左键只用于点选和拖放部署。</p>' +
      '<h3>部署与道具</h3><ul><li>把底部待部署栏的卡片<b>拖到地图上</b>即可部署；也可以点击卡片选中，再点击地块。拖动时会预览作用范围。</li><li><b>拦截器</b>放下后由你设定朝向：移动鼠标调整扇形攻击区域，单击确认，按 Esc 或右键取消（确认前不消耗算力）。</li><li><b>防火墙 / 蜜罐</b>只能放在入口、出口之外的链路上；<b>防火墙 / 网闸</b>放在交换节点上会隔离该节点；<b>拦截器 / 沙箱 / 修复进程</b>只能放在设备平台上。</li><li><b>道具</b>：点击卡片，再点击目标。投放位置与影响范围在确认前可见；应急隔离器与协议降级会预览改道后的路线。</li><li>会封死某个入口或场上敌人的操作无法完成，也不消耗资源，场上会标出被封死的位置。</li></ul>' +
      '<h3>选中与操作</h3><ul><li>点击塔：升级、选择分支、释放技能、撤下。点击敌人或地块可查看说明。</li><li>塔优先攻击沿路线离出口最近的有效目标；被阻挡的攻塔敌人会攻击挡住它的塔。</li></ul>' +
      '<h3>快捷键</h3><table><tr><td>1 – 6</td><td>选择塔　　7 – 9 选择道具</td></tr><tr><td>空格</td><td>暂停 / 继续　　F 切换速度</td></tr><tr><td>Enter</td><td>开始下一波</td></tr><tr><td>U / Q / X</td><td>升级 / 技能 / 撤下（针对选中的塔）</td></tr><tr><td>Esc</td><td>取消当前操作 / 关闭面板 / 打开菜单</td></tr></table>' +
      '<h3>改道</h3><ul><li>隔离节点会截断这一格的道路，敌人从当前位置沿新路转向；解除隔离后恢复直通。</li><li>节点恢复直通后有 ' + TD.Sim.ISO_CD + ' 秒的再次隔离间隔。隔离消耗情报，撤下只返还部分算力，敌人也会攻击隔离点——反复改道并非无代价。</li><li>旧链路（含协议降级区域）减速并使木马显形，敌人选择路线时也会考虑其较慢的通行速度。</li></ul></div>';
  };
  UI.prototype._buildSettings = function () {
    var self = this, a = this.app;
    var rows = [['master', '主音量'], ['music', '音乐与环境声'], ['sfx', '音效']];
    var h = rows.map(function (r) { return '<div class="set"><label>' + r[1] + '</label><input type="range" min="0" max="100" data-vol="' + r[0] + '" value="' + Math.round(a.audio.vol[r[0]] * 100) + '"><output>' + Math.round(a.audio.vol[r[0]] * 100) + '</output></div>'; }).join('');
    h += '<div class="set"><label>画质</label><div class="opts" data-opt="quality"><button data-v="2">高</button><button data-v="1">中</button><button data-v="0">低</button></div></div>';
    h += '<div class="set"><label>自动开波</label><div class="opts" data-opt="autoStart"><button data-v="1">开</button><button data-v="0">关</button></div></div>';
    h += '<div class="set"><label>静音</label><div class="opts" data-opt="mute"><button data-v="1">开</button><button data-v="0">关</button></div></div>';
    $('settings-body').innerHTML = h;
    $('settings-body').addEventListener('input', function (e) { var k = e.target.dataset.vol; if (!k) return; a.audio.init(); a.audio.setVolume(k, e.target.value / 100); e.target.nextElementSibling.textContent = e.target.value; });
    $('settings-body').addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      var opt = b.parentNode.dataset.opt, v = b.dataset.v;
      if (opt === 'quality') a.setQuality(+v); else if (opt === 'autoStart') a.setAutoStart(v === '1'); else if (opt === 'mute') a.setMuted(v === '1');
      a.audio.init(); a.audio.sfx('click'); self._syncSettings();
    });
    this._syncSettings();
  };
  UI.prototype._syncSettings = function () {
    var a = this.app;
    Array.prototype.forEach.call($('settings-body').querySelectorAll('.opts'), function (o) {
      var k = o.dataset.opt, cur = k === 'quality' ? a.settings.quality : (k === 'autoStart' ? (a.settings.autoStart ? '1' : '0') : (a.audio.muted ? '1' : '0'));
      Array.prototype.forEach.call(o.children, function (b) { b.classList.toggle('on', b.dataset.v === String(cur)); });
    });
    Array.prototype.forEach.call($('settings-body').querySelectorAll('input[type=range]'), function (r) { r.value = Math.round(a.audio.vol[r.dataset.vol] * 100); r.nextElementSibling.textContent = r.value; });
    $('btn-mute').innerHTML = icon(a.audio.muted ? 'mute' : 'sound');
  };

  /* ───────────── 对局绑定 ───────────── */
  UI.prototype.bind = function (sim, opts) {
    this.sim = sim; this.armed = null; this.drag = null; this.facing = null; this.sel = null; this.infoSel = null; this.infoKey = '';
    this.logLines = []; $('log').innerHTML = ''; this.lastWaveKey = '';
    this.world.setSelection(null); this.world.setGhost(null); this.world.setPreview(null); this.world.setValidCells([], []); this.world.setHover(-1);
    $('map-name').textContent = sim.map.name + ' · ' + sim.map.kind;
    this.setDemo(!!(opts && opts.demo));
    this._syncTop();
    $('toasts').innerHTML = '';
    this.log('守护进程已上线，地图「' + sim.map.name + '」载入完成', 'g');
    this.log('拖动底部卡片到地图上部署；按 Enter 开始第 1 波', '');
    this.renderForecast(); this.renderInfo();
  };
  UI.prototype.setDemo = function (on) {
    this.demo = on; $('hud').classList.toggle('demo', on); document.body.classList.toggle('demo', on);
    if (!on) { this.caption(null); this.cursor(null); }
    this._insets();
  };
  UI.prototype.caption = function (html) {
    var c = $('caption');
    if (!html) { c.classList.remove('on'); return; }
    c.firstElementChild.innerHTML = html; c.classList.add('on');
  };
  UI.prototype.cursor = function (o) {
    var c = this.cursorEl;
    if (!o) { c.classList.remove('on'); return; }
    c.classList.add('on'); c.style.transform = 'translate(' + Math.round(o.x) + 'px,' + Math.round(o.y) + 'px)';
    c.classList.toggle('down', !!o.down); c.classList.toggle('drag', !!o.drag);
    var tag = c.querySelector('.tag'); tag.textContent = o.tag || ''; tag.classList.toggle('on', !!o.tag);
  };

  /* ───────────── 每帧刷新 ───────────── */
  UI.prototype.frame = function (dt) {
    var sim = this.sim; if (!sim) return;
    var c = Math.floor(sim.compute), i = Math.floor(sim.intel), hp = Math.ceil(sim.integrity);
    this._set('res-c', c); this._set('res-i', i); this._set('res-h', hp);
    var hb = $('res-h'); hb.querySelector('.bar i').style.width = (sim.integrity / sim.maxIntegrity * 100) + '%';
    hb.classList.toggle('warn', hp <= 60 && hp > 30); hb.classList.toggle('crit', hp <= 30);
    var wv = Math.min(sim.wave + 1, sim.totalWaves);
    var w = $('res-w'); if (w._v !== wv) { w._v = wv; w.querySelector('b').textContent = wv; w.querySelector('span').textContent = '/' + sim.totalWaves; }
    // 波次按钮与预报
    var key = sim.phase + ':' + sim.wave;
    if (key !== this.lastWaveKey) { this.lastWaveKey = key; this.renderForecast(); }
    var bw = $('btn-wave');
    if (sim.phase === 'prep') {
      var txt = sim.wave === 0 ? '开始第 1 波' : (sim.prepT != null ? '立即出兵（' + Math.ceil(sim.prepT) + 's）' : '开始第 ' + (sim.wave + 1) + ' 波');
      if (bw._t !== txt) { bw._t = txt; bw.innerHTML = txt + ' <kbd>Enter</kbd>'; }
      bw.classList.remove('off');
    } else if (bw._t !== 'in') { bw._t = 'in'; bw.innerHTML = sim.phase === 'wave' ? '第 ' + (sim.wave + 1) + ' 波进行中…' : '—'; bw.classList.add('off'); }
    // 卡片
    for (var id in this.cards) {
      var cd = this.cards[id], def = cd.def, poor, cool = 0;
      if (cd.isT) poor = sim.compute < def.cost.c || sim.intel < def.cost.i;
      else { poor = (def.res === 'i' ? sim.intel : sim.compute) < def.cost; cool = sim.itemCd[id]; }
      if (cd._poor !== poor) { cd._poor = poor; cd.el.classList.toggle('poor', poor); }
      var cl = cool > 0 ? Math.ceil(cool) : 0;
      if (cd._cool !== cl) { cd._cool = cl; var ce = cd.el.querySelector('.cool'); ce.style.height = cool > 0 ? Math.round(cool / def.cd * 100) + '%' : '0'; ce.textContent = cl || ''; }
      var arm = (this.armed && this.armed.id === id) || (this.drag && this.drag.id === id) || (this.facing && this.facing.type === id);
      if (cd._arm !== arm) { cd._arm = arm; cd.el.classList.toggle('armed', !!arm); }
    }
    if (this.armed || this.drag) { this._validT = (this._validT || 0) - dt; if (this._validT <= 0) { this._validT = 0.4; this._showValid(); } }
    this.infoT -= dt;
    if (this.infoT <= 0) { this.infoT = 0.12; this.updateInfo(); }
  };
  UI.prototype._set = function (id, v) { var el = $(id); if (el._v !== v) { el._v = v; el.querySelector('b').textContent = v; } };

  UI.prototype.renderForecast = function () {
    var sim = this.sim, wi = sim.phase === 'prep' ? sim.wave : sim.wave, fc = sim.forecast(Math.min(wi, sim.totalWaves - 1)), h = '', self = this;
    if (sim.phase !== 'prep') { h += '<div class="fc-row" style="--c:#ffb23e"><span class="chip">!</span><div><div class="nm">第 ' + (sim.wave + 1) + ' 波进行中</div><div class="fc-items"><span class="fi">剩余敌人 ' + sim.enemies.length + ' · 待入场 ' + sim.spawnQ.length + '</span></div></div></div>'; }
    sim.grid.entries.forEach(function (en) {
      var f = fc[en.id], dest = sim.routes[en.id] ? sim.routes[en.id].exit : '?';
      var items = f ? f.items.map(function (it) {
        var boss = !!TD.BOSSES[it.type];
        return '<span class="fi' + (boss ? ' boss' : '') + '" title="' + ((TD.ENEMIES[it.type] || TD.BOSSES[it.type] || {}).name || '') + '">' + icon(it.type) + '×' + it.count + '</span>';
      }).join('') : '<span class="fi">—</span>';
      h += '<div class="fc-row" style="--c:' + TD.ENTRY_CSS[en.id] + '"><span class="chip">' + en.id + '</span><div style="flex:1"><div class="nm">' + en.name + '<span>→ 出口 ' + dest + '</span></div><div class="fc-items">' + items + '</div></div></div>';
    });
    $('forecast').innerHTML = h;
    $('fc-wave').textContent = '第 ' + (Math.min(wi, sim.totalWaves - 1) + 1) + ' / ' + sim.totalWaves + ' 波' + (sim.map.floodWave === wi + 1 ? ' · 洪峰' : '') + (wi === sim.totalWaves - 1 ? ' · Boss' : '');
  };

  /* ───────────── 日志 / 提示 ───────────── */
  UI.prototype.log = function (text, cls) {
    var t = this.sim ? this.sim.time : 0;
    this.logLines.push('<div><span class="t">[' + TD.pad2(Math.floor(t / 60)) + ':' + TD.pad2(Math.floor(t % 60)) + ']</span><span class="' + (cls || '') + '">' + esc(text) + '</span></div>');
    if (this.logLines.length > 30) this.logLines.shift();
    var el = $('log'); el.innerHTML = this.logLines.join(''); el.scrollTop = el.scrollHeight;
  };
  UI.prototype.toast = function (text, cls, dur) {
    if (this.demo) return;
    var box = $('toasts'), el = document.createElement('div'); el.className = 'toast ' + (cls || ''); el.textContent = text;
    box.appendChild(el);
    while (box.children.length > 4) box.removeChild(box.firstChild);
    setTimeout(function () { el.classList.add('out'); setTimeout(function () { el.remove(); }, 320); }, (dur || 3.2) * 1000);
  };
  UI.prototype.banner = function (text, sub) {
    var b = $('banner'); b.innerHTML = text + (sub ? '<small>' + sub + '</small>' : '');
    b.classList.remove('show'); void b.offsetWidth; b.classList.add('show');
  };
  UI.prototype.hint = function (text) { var h = $('hint'); if (!text) { h.classList.remove('on'); return; } h.textContent = text; h.classList.add('on'); };
  UI.prototype._tip = function (html, x, y) {
    var t = $('tooltip');
    if (!html) { t.style.display = 'none'; return; }
    if (t._h !== html) { t.innerHTML = html; t._h = html; }
    t.style.display = 'block';
    var w = t.offsetWidth, h = t.offsetHeight;
    t.style.left = Math.min(window.innerWidth - w - 8, x + 18) + 'px'; t.style.top = Math.min(window.innerHeight - h - 8, y + 20) + 'px';
  };
  UI.prototype._cardTip = function (el) {
    var id = el.dataset.id, d = TD.TOWERS[id] || TD.ITEMS[id], r = el.getBoundingClientRect();
    var h = '<b>' + d.name + '</b>　<span style="color:#86a3b8">' + (TD.TOWERS[id] ? d.role : '道具') + '</span><br>' + d.desc + '<br><span style="color:#86a3b8">位置：' + PLACE[id] + '　快捷键 ' + TKEY[id] + '</span>';
    this._tip(h, r.left, r.top - 260);
  };

  /* ───────────── 部署 / 道具 / 朝向 ───────────── */
  UI.prototype._arm = function (o, dragging) {
    if (!this.sim || this.sim.phase === 'won' || this.sim.phase === 'lost') return;
    this._cancel(true);
    if (dragging) this.drag = o; else this.armed = o;
    this.world.setSelection(null); this.sel = null; this.renderInfo();
    this._validT = 0;
    if (o.kind === 'item') this.hint('选择目标：' + TD.ITEMS[o.id].target + ' · Esc / 右键取消');
    else if (o.id === 'interceptor') this.hint('拖到设备平台上，松开后设定朝向');
    else this.hint('拖到地图上部署 · Esc / 右键取消');
  };
  UI.prototype._cancel = function (silent) {
    this.armed = null; this.drag = null; this.facing = null;
    this.world.setGhost(null); this.world.setPreview(null); this.world.setValidCells([], []); this.world.setHover(-1);
    this.hint(null); this._tip(null);
  };
  UI.prototype._showValid = function () {
    var o = this.armed || this.drag; if (!o || o.kind !== 'tower') return;
    var sim = this.sim, good = [], bad = [], cells = sim.grid.cells;
    for (var i = 0; i < cells.length; i++) {
      if (cells[i].type === 'void' || cells[i].type === 'obstacle') continue;
      var chk = sim.checkPlace(o.id, i, true);
      if (chk.ok) good.push(i); else if (cells[i].type === 'node' && TD.TOWERS[o.id].place.indexOf('node') >= 0) bad.push(i);
    }
    this.world.setValidCells(good, bad);
  };
  UI.prototype._move = function (x, y) {
    if (this.demo) return;
    var sim = this.sim, w = this.world;
    if (!sim || this.app.inMenu) return;
    var rect = w.canvas.getBoundingClientRect();
    if (x < rect.left || x > rect.right || y < rect.top || y > rect.bottom) { if (!this.drag) return; }
    if (this.facing) {
      var gp = w.groundAt(x, y, w.cellY(this.facing.idx)), c = sim.grid.cells[this.facing.idx];
      this.facing.ang = Math.atan2(gp.z - w.Z(c.z), gp.x - w.X(c.x));
      w.setGhost(this.facing.type, this.facing.idx, this.facing.ang);
      return;
    }
    var o = this.armed || this.drag;
    if (!o) {
      var pk = w.pick(x, y);
      w.setHover(pk.idx, null);
      w.canvas.style.cursor = (pk.tower || pk.enemy) ? 'pointer' : 'default';
      return;
    }
    w.canvas.style.cursor = 'crosshair';
    var p = w.pick(x, y), idx = p.idx;
    this._hover(o, idx, x, y);
  };
  UI.prototype._hover = function (o, idx, x, y) {
    var sim = this.sim, w = this.world, h = '';
    if (idx < 0) { w.setHover(-1); w.setGhost(o.kind === 'tower' ? o.id : null, -1); w.setPreview(null); this._tip(null); return; }
    var cell = sim.grid.cells[idx];
    if (o.kind === 'tower') {
      var chk = sim.checkPlace(o.id, idx), def = TD.TOWERS[o.id];
      w.setHover(idx, chk.ok); w.setGhost(o.id, idx);
      w.setPreview(chk.ok && chk.isolates ? chk.routes : null);
      h = '<b>' + def.name + '</b> → ' + STATE_NAMES[cell.type] + (cell.node ? '「' + cell.node.name + '」' : '');
      if (chk.ok) {
        h += '<br><span class="good">可部署</span>　' + costHtml(def.cost.c, def.cost.i);
        if (chk.isolates) h += '<br>隔离后：' + this._routeDiff(chk.routes);
      } else h += '<br><span class="bad">' + esc(chk.reason) + '</span>';
    } else {
      var chk2 = sim.checkItem(o.id, idx), def2 = TD.ITEMS[o.id];
      w.setHover(idx, chk2.ok);
      if (o.id === 'downgrade') { w.setRange(chk2.ok ? { r: def2.r, x: cell.x, z: cell.z, idx: idx, color: 0xffa53e } : null); w.setValidCells(chk2.ok ? chk2.cells : [], []); w.setPreview(chk2.ok ? chk2.routes : null); }
      else if (o.id === 'isolator') { w.setRange(null); w.setPreview(chk2.ok ? chk2.routes : null); }
      else { w.setRange(chk2.ok ? { r: 0.7, x: cell.x, z: cell.z, idx: idx, color: 0x5dff9c } : null); }
      h = '<b>' + def2.name + '</b> → ' + STATE_NAMES[cell.type] + (cell.node ? '「' + cell.node.name + '」' : '');
      if (chk2.ok) h += '<br><span class="good">可投放</span>　' + costHtml(def2.res === 'c' ? def2.cost : 0, def2.res === 'i' ? def2.cost : 0) + (o.id !== 'restore' ? '<br>投放后：' + this._routeDiff(chk2.routes) : '');
      else h += '<br><span class="bad">' + esc(chk2.reason) + '</span>';
    }
    this._tip(h, x, y);
  };
  UI.prototype._routeDiff = function (routes) {
    var sim = this.sim, out = [], none = true;
    Object.keys(routes).forEach(function (id) {
      var r = routes[id], o = sim.routes[id];
      if (r.changed) { none = false; out.push('<span class="rt"><i style="background:' + TD.ENTRY_CSS[id] + '"></i>' + id + ' → 出口 ' + r.exit + '　路程 ' + o.cost + ' → ' + r.cost + ' 格</span>'); }
    });
    if (none) return '<span style="color:#86a3b8">各入口路线不变</span>';
    return out.join('');
  };
  UI.prototype._up = function (x, y) {
    if (this.demo) return;
    var d = this.drag; if (!d) return;
    this.drag = null;
    var el = document.elementFromPoint(x, y);
    if (el && el.closest && el.closest('#cards')) { this.armed = d; return; }
    var pk = this.world.pick(x, y);
    this._drop(d, pk.idx, x, y);
  };
  UI.prototype._drop = function (o, idx, x, y) {
    var sim = this.sim, w = this.world;
    if (idx < 0) { this._cancel(); return; }
    if (o.kind === 'tower') {
      var chk = sim.checkPlace(o.id, idx);
      if (!chk.ok) {
        this.toast(chk.reason, 'bad'); this.app.audio.sfx('reject');
        if (chk.sealed) w.showReject(chk.sealed);
        if (this.armed) { w.setGhost(o.id, idx); w.setHover(idx, false); } else this._cancel();
        return;
      }
      if (o.id === 'interceptor') {
        this.facing = { type: o.id, idx: idx, ang: 0 }; this.armed = null;
        var c = sim.grid.cells[idx];
        w.setGhost(o.id, idx, 0); w.setValidCells([], []); w.setPreview(null); w.setHover(idx, true);
        this._tip(null); this.hint('移动鼠标设定朝向，单击确认 · Esc / 右键取消（不消耗算力）');
        this.app.audio.sfx('click');
        return;
      }
      var r = sim.place(o.id, idx);
      if (r.ok) { this.app.audio.sfx('place'); this._cancel(); this._select({ type: 'tower', ref: r.tower }); }
    } else {
      var chk2 = sim.checkItem(o.id, idx);
      if (!chk2.ok) {
        this.toast(chk2.reason, 'bad'); this.app.audio.sfx('reject'); if (chk2.sealed) w.showReject(chk2.sealed);
        // 点选模式下保留瞄准状态，拖放模式下直接收起
        if (this.armed) { w.setHover(idx, false); this._tip(null); } else this._cancel();
        return;
      }
      var r2 = sim.useItem(o.id, idx);
      if (r2.ok) { this.app.audio.sfx(o.id === 'downgrade' ? 'downgrade' : (o.id === 'restore' ? 'restore' : 'item')); this._cancel(); }
    }
  };
  UI.prototype._click = function (x, y) {
    var sim = this.sim, w = this.world;
    if (!sim || this.app.inMenu) return;
    this.app.audio.init();
    if (this.facing) {
      var f = this.facing, r = sim.place(f.type, f.idx, f.ang);
      if (r.ok) { this.app.audio.sfx('place'); this._cancel(); this._select({ type: 'tower', ref: r.tower }); }
      else { this.toast(r.reason, 'bad'); this.app.audio.sfx('reject'); this._cancel(); }
      return;
    }
    if (this.armed) { var pk0 = w.pick(x, y); this._drop(this.armed, pk0.idx, x, y); return; }
    var pk = w.pick(x, y);
    if (pk.tower) this._select({ type: 'tower', ref: pk.tower });
    else if (pk.enemy) this._select({ type: 'enemy', ref: pk.enemy });
    else if (pk.cell) this._select({ type: 'cell', idx: pk.idx });
    else this._select(null);
    this.app.audio.sfx('click');
  };
  UI.prototype._select = function (s) {
    this.sel = s; this.world.setSelection(s);
    if (s && s.type === 'tower') this.world.setRange({ type: s.ref.type, x: s.ref.x, z: s.ref.z, idx: s.ref.cell, facing: s.ref.facing }); else this.world.setRange(null);
    this.infoSel = null; this.renderInfo();
  };
  UI.prototype._act = function (act, arg) {
    var sim = this.sim, s = this.sel;
    if (!sim || !s || s.type !== 'tower' || s.ref.dead) return;
    var T = s.ref, r = null;
    if (act === 'up') r = sim.upgrade(T);
    else if (act === 'branch') r = sim.upgrade(T, arg);
    else if (act === 'skill') r = sim.castSkill(T);
    else if (act === 'sell') { r = sim.sell(T); if (r.ok) { this.app.audio.sfx('sell'); this._select(null); } }
    if (r && !r.ok) { this.toast(r.reason, 'bad'); this.app.audio.sfx('reject'); }
    else if (r && r.ok) { if (act === 'up' || act === 'branch') this.app.audio.sfx('upgrade'); if (act === 'skill') this.app.audio.sfx(T.type === 'honeypot' ? 'trap' : 'redundancy'); }
    this.infoSel = null; this.renderInfo();
  };
  UI.prototype._key = function (e) {
    var app = this.app;
    if (e.target && /INPUT|TEXTAREA/.test(e.target.tagName)) return;
    var k = e.key;
    if (k === 'Escape') {
      if (this.armed || this.drag || this.facing) { this._cancel(); return; }
      if (this.current === 'pause') { app.closePause(); return; }
      if (this.current && this.current !== 'menu') { this.back(); return; }
      if (!app.inMenu) { if (this.sel) this._select(null); else app.openPause(); return; }
      return;
    }
    if (this.demo || app.inMenu) return;
    if (k === ' ') { e.preventDefault(); app.togglePause(); }
    else if (k === 'f' || k === 'F') app.cycleSpeed();
    else if (k === 'r' || k === 'R') this.world.rig.reset(false);
    else if (k === 'Enter') app.startWave();
    else if (k >= '1' && k <= '9') {
      var ids = ['firewall', 'honeypot', 'gate', 'interceptor', 'sandbox', 'repair', 'isolator', 'downgrade', 'restore'], id = ids[+k - 1];
      if (this.armed && this.armed.id === id) this._cancel(); else { app.audio.init(); app.audio.sfx('click'); this._arm({ kind: TD.TOWERS[id] ? 'tower' : 'item', id: id }); }
    }
    else if (k === 'u' || k === 'U') this._act('up');
    else if (k === 'q' || k === 'Q') this._act('skill');
    else if (k === 'x' || k === 'X') this._act('sell');
    else if (k === 'ArrowLeft') this.world.rig.orbit(40, 0); else if (k === 'ArrowRight') this.world.rig.orbit(-40, 0);
    else if (k === 'ArrowUp') this.world.rig.orbit(0, 30); else if (k === 'ArrowDown') this.world.rig.orbit(0, -30);
    else if (k === 'w' || k === 'W') this.world.rig.pan(0, 40); else if (k === 's' || k === 'S') this.world.rig.pan(0, -40);
    else if (k === 'a' || k === 'A') this.world.rig.pan(40, 0); else if (k === 'd' || k === 'D') this.world.rig.pan(-40, 0);
    else if (k === '+' || k === '=') this.world.rig.zoom(-120); else if (k === '-' || k === '_') this.world.rig.zoom(120);
  };

  /* ───────────── 选中信息面板 ───────────── */
  UI.prototype.renderInfo = function () {
    var s = this.sel, sim = this.sim, el = $('info'), h = '';
    this.infoSel = s;
    if (!sim || !s) {
      h = '<div class="empty"><b>未选中任何对象</b>点击塔、敌人或地块查看详情。<br><br>把底部卡片拖到地图上部署；拦截器放下后设定朝向。右键或 Esc 取消操作。<br><br><span style="color:#ffb23e">改道提示</span><br>' + sim.map.tips.map(function (t) { return '· ' + t; }).join('<br>') + '</div>';
      el.innerHTML = h; return;
    }
    if (s.type === 'tower') {
      var T = s.ref, d = T.def, st = T.stats;
      if (T.dead) { this._select(null); return; }
      var lvName = T.level === 2 ? (T.branch ? d.branches[T.branch].name : d.levels[1].name) : d.levels[0].name;
      h += '<div class="hd"><span class="ic" style="color:' + d.color + '">' + TD.Icons[T.type] + '</span><h4>' + d.name + '<span class="tag">' + d.role + '</span><small>Lv.' + T.level + ' · ' + lvName + '　' + (T.node ? '节点「' + T.node.name + '」' : STATE_NAMES[sim.grid.type[T.cell]]) + '</small></h4></div>';
      h += '<div class="hp" id="if-hp"><i></i></div><div class="hpn"><span id="if-hpn"></span><span id="if-st"></span></div><div class="st-list" id="if-status"></div>';
      h += '<div class="stats">' + this._towerStats(T) + '</div>';
      h += '<div class="desc">' + (T.level === 2 && T.branch ? d.branches[T.branch].desc : d.desc) + '</div>';
      h += '<div class="acts" id="if-acts"></div>';
    } else if (s.type === 'enemy') {
      var e = s.ref, ed = e.def;
      if (e.dead) { this._select(null); return; }
      h += '<div class="hd"><span class="ic" style="color:' + (ed.color || '#ff5a8a') + '">' + (TD.Icons[e.type] || '') + '</span><h4>' + ed.name + (e.boss ? '<span class="tag" style="color:#ff8fa8;border-color:#ff5a8a">BOSS</span>' : '') + '<small>' + ed.brief + '</small></h4></div>';
      h += '<div class="hp low" id="if-hp"><i></i></div><div class="hpn"><span id="if-hpn"></span><span id="if-st"></span></div><div class="st-list" id="if-status"></div>';
      h += '<div class="stats"><div><span>速度　</span>' + e.speed.toFixed(2) + ' 格/秒</div><div><span>占阻挡　</span>' + e.block + '</div><div><span>突破损失　</span>' + e.leak + '</div><div><span>回收　</span>' + e.rewardC + (e.rewardI ? ' + ' + e.rewardI + ' 情报' : '') + '</div></div>';
      h += '<div class="desc">' + ed.desc + '</div>';
      if (e.boss && ed.skills) h += '<div class="desc">' + ed.skills.map(function (k) { return '<b style="color:#ffb23e">' + k.name + '</b>　' + k.desc; }).join('<br>') + '</div>';
    } else {
      var c = sim.grid.cells[s.idx], ter = TD.TERRAINS.filter(function (t) { return t.id === c.type; })[0];
      var cIcon = { link: 'route', platform: 'sandbox', node: 'gate', old: 'slow', obstacle: 'lock', entry: 'wave', exit: 'integrity' }[c.type] || 'route';
      h += '<div class="hd"><span class="ic" style="color:#7fe8ff">' + (TD.Icons[cIcon] || '') + '</span><h4>' + (c.node ? c.node.name : (c.entry ? '入口 ' + c.entry.id + '「' + c.entry.name + '」' : (c.exit ? '出口 ' + c.exit.id + '「' + c.exit.name + '」' : STATE_NAMES[c.type]))) + '<small>地块 (' + c.x + ', ' + c.z + ')</small></h4></div>';
      h += '<div class="st-list" id="if-status"></div>';
      if (c.node) h += '<div class="desc">' + c.node.note + '。' + (TD.TERRAINS.filter(function (t) { return t.id === 'node'; })[0].desc) + '</div>';
      else if (c.type === 'obstacle') h += '<div class="desc">' + (c.variant === 'F' ? '公网流：横贯战场的公共流量带，恶意程序无法借道，只有专线隧道与旧专线两处跨越点。' : (c.variant === 'G' ? '气隙：与外网物理隔离的核心区域，运维环只能绕行。' : '数据设施：不能通行，也不能部署。')) + '</div>';
      else if (ter) h += '<div class="desc">' + ter.desc + '</div>';
      var can = Object.keys(TD.TOWERS).filter(function (id) { return TD.TOWERS[id].place.indexOf(c.type) >= 0; }).map(function (id) { return TD.TOWERS[id].name; });
      if (can.length) h += '<div class="desc"><b style="color:#3fe3ff">可部署　</b>' + can.join('、') + '</div>';
    }
    el.innerHTML = h;
    this.updateInfo();
  };
  UI.prototype._towerStats = function (T) {
    var st = T.stats, h = '';
    function row(a, b) { h += '<div><span>' + a + '　</span>' + b + '</div>'; }
    row('耐久', T.maxHp);
    if (st.cap) row('阻挡容量', st.cap);
    if (st.taunt) row('吸引范围', st.taunt + ' 格');
    if (st.range) row('范围', st.range + ' 格');
    if (st.half) row('扇区', '±' + st.half + '°');
    if (st.dmg) row(st.hits ? '还击' : '伤害', st.dmg + (st.hits ? ' × ' + st.hits : '') + ' / ' + st.cd + 's');
    if (st.pierce) row('贯穿', st.pierce + ' 个');
    if (st.slow) row('减速', Math.round(st.slow * 100) + '% · ' + st.slowDur + 's');
    if (st.bonus) row('显形增伤', '+' + Math.round(st.bonus * 100) + '%');
    if (st.heal) row('治疗', st.heal + ' / 秒');
    if (st.reflect) row('反弹', Math.round(st.reflect * 100) + '%');
    if (st.thorns) row('反震', st.thorns);
    if (st.boom) row('爆炸', st.boom + ' / ' + st.boomR + ' 格');
    if (st.trapDur) row('诱捕', st.trapDur + 's' + (st.trapDps ? ' · ' + st.trapDps + ' / 秒' : ''));
    row('击杀', T.kills);
    return h;
  };
  UI.prototype.updateInfo = function () {
    var s = this.infoSel, sim = this.sim;
    if (!sim || !s) return;
    var hpEl = $('if-hp'), hpn = $('if-hpn'), stEl = $('if-st'), status = $('if-status'), acts = $('if-acts');
    function setH(el, html) { if (el && el._h !== html) { el.innerHTML = html; el._h = html; } }
    if (s.type === 'tower') {
      var T = s.ref;
      if (T.dead) { this._select(null); return; }
      hpEl.firstElementChild.style.width = (T.hp / T.maxHp * 100) + '%'; hpEl.classList.toggle('low', T.hp / T.maxHp < 0.3);
      setH(hpn, '生命 ' + Math.ceil(T.hp) + ' / ' + T.maxHp);
      setH(stEl, T.shield > 0 ? '护盾 ' + Math.ceil(T.shield) : '');
      var st = [];
      if (T.encT > 0) st.push('<span class="stt bad">' + icon('lock') + '被加密 ' + T.encT.toFixed(1) + 's</span>');
      if (T.jamT > 0) st.push('<span class="stt bad">' + icon('jam') + '干扰 ' + T.jamT.toFixed(1) + 's</span>');
      if (T.shield > 0) st.push('<span class="stt good">' + icon('shield') + '护盾 ' + Math.ceil(T.shield) + '</span>');
      if (T.node) st.push('<span class="stt info">' + icon('gate') + '隔离节点中</span>');
      if (T.blocked.length) st.push('<span class="stt info">拦住 ' + T.blocked.length + ' 个敌人</span>');
      setH(status, st.join(''));
      var key = T.id + ':' + T.level + ':' + T.branch + ':' + (T.def.skill ? 1 : 0) + ':' + Math.floor(sim.compute) + ':' + Math.floor(sim.intel) + ':' + (T.skillCd > 0 ? Math.ceil(T.skillCd) : 0) + ':' + (T.encT > 0 ? 1 : 0) + ':' + sim.phase;
      if (acts._k !== key) {
        acts._k = key; var h = '', d = T.def;
        if (T.level < 2) {
          if (d.branches) {
            Object.keys(d.branches).forEach(function (k2) { var b = d.branches[k2], chk = sim.checkUpgrade(T, k2); h += '<button class="btn' + (chk.ok ? '' : ' off') + '" data-act="branch" data-arg="' + k2 + '"><span>升级 Lv.2 · 分支「' + b.name + '」<small>' + b.desc + '</small></span><span class="cost">' + costHtml(b.cost.c, b.cost.i) + '</span></button>'; });
          } else { var chk2 = sim.checkUpgrade(T); h += '<button class="btn' + (chk2.ok ? '' : ' off') + '" data-act="up"><span>升级 Lv.2 · ' + d.levels[1].name + '<small>' + d.lv2 + '</small></span><span class="cost">' + costHtml(d.up.c, d.up.i) + '</span></button>'; }
        }
        if (d.skill) { var ok = sim.checkSkill(T).ok; h += '<button class="btn' + (ok ? '' : ' off') + '" data-act="skill"><span>技能「' + d.skill.name + '」<small>' + d.skill.desc + '</small></span><span class="cd">' + (T.skillCd > 0 ? Math.ceil(T.skillCd) + 's' : '就绪') + ' <kbd>Q</kbd></span></button>'; }
        h += '<button class="btn danger" data-act="sell"><span>撤下</span><span class="cost c-c">' + icon('compute') + '+' + sim.sellValue(T) + '</span></button>';
        acts.innerHTML = h;
      }
    } else if (s.type === 'enemy') {
      var e = s.ref;
      if (e.dead) { this._select(null); return; }
      hpEl.firstElementChild.style.width = (e.hp / e.maxHp * 100) + '%';
      setH(hpn, '生命 ' + Math.ceil(e.hp) + ' / ' + e.maxHp);
      setH(stEl, e.shield > 0 ? '护盾 ' + Math.ceil(e.shield) : '');
      var st2 = [];
      if (e.type === 'trojan' && !e.revealed) st2.push('<span class="stt bad">' + icon('eye') + '伪装中（远程单体无法选中）</span>');
      if (e.revealed && e.def.disguised) st2.push('<span class="stt good">' + icon('eye') + '已显形</span>');
      if (e.latent && !e.revealed) st2.push('<span class="stt bad">' + icon('eye') + '潜伏（需检测）</span>');
      if (e.shield > 0) st2.push('<span class="stt info">' + icon('shield') + '护盾</span>');
      if (e.slowT > 0) st2.push('<span class="stt info">' + icon('slow') + '减速</span>');
      if (e.stunT > 0) st2.push('<span class="stt bad">' + icon('trap') + '被困住 ' + e.stunT.toFixed(1) + 's</span>');
      if (e.armor < 1) st2.push('<span class="stt bad">' + icon('shield') + '护甲强化</span>');
      if (e.blockedBy) st2.push('<span class="stt info">被' + e.blockedBy.def.name + '拦住</span>');
      if (e.intent === 'lure') st2.push('<span class="stt bad">被蜜罐诱骗</span>');
      if (e.intent === 'siege') st2.push('<span class="stt bad">正在冲击「' + e.siege.name + '」</span>');
      if (e.flying) st2.push('<span class="stt info">飞行 · 只有拦截器能攻击</span>');
      if (e.boss) st2.push('<span class="stt bad">阶段 ' + e.phase + '</span>');
      setH(status, st2.join(''));
    } else {
      var c = sim.grid.cells[s.idx], st3 = [];
      if (c.node) {
        st3.push(c.node.isolated ? '<span class="stt bad">' + icon('gate') + '已隔离：这一格不能通行</span>' : '<span class="stt good">' + icon('gate') + '直通</span>');
        if (c.node.cooldown > 0 && !c.node.isolated) st3.push('<span class="stt info">' + icon('clock') + '再次隔离间隔 ' + Math.ceil(c.node.cooldown) + 's</span>');
        if (c.node.isolator) st3.push('<span class="stt info">应急隔离器 ' + Math.ceil(c.node.isolator.t) + 's · 耐久 ' + Math.ceil(c.node.isolator.hp) + '</span>');
      }
      if (c.type === 'old' || sim.cost[s.idx] > 2) st3.push('<span class="stt info">' + icon('slow') + '旧协议：减速并显形</span>');
      if (sim.blocked[s.idx] && c.type !== 'node') st3.push('<span class="stt bad">' + icon('lock') + '被临时锁死</span>');
      var feeds = [];
      for (var id in sim.routes) if (sim.routes[id].cells.indexOf(s.idx) >= 0) feeds.push(id);
      if (feeds.length) st3.push('<span class="stt info">当前路线经过：' + feeds.join('、') + '</span>');
      setH(status, st3.join(''));
    }
  };

  /* ───────────── 事件 → 界面反馈 ───────────── */
  UI.prototype.handleEvents = function (events) {
    var sim = this.sim, a = this.app, au = a.audio, self = this;
    for (var i = 0; i < events.length; i++) {
      var ev = events[i], nm;
      switch (ev.t) {
        case 'wave':
          this.banner('第 ' + (ev.wave + 1) + ' 波', ev.flood ? '洪峰 · 三个入口同时出兵' : (ev.wave === sim.totalWaves - 1 ? '最终波 · Boss 即将现身' : '恶意流量进入网络'));
          this.log('第 ' + (ev.wave + 1) + ' 波开始' + (ev.flood ? '（洪峰）' : ''), 'w'); au.sfx('wave'); break;
        case 'waveEnd': this.toast('第 ' + (ev.wave + 1) + ' 波已击退：+' + ev.bonus + ' 算力，+' + ev.intel + ' 情报', 'good'); this.log('第 ' + (ev.wave + 1) + ' 波击退，回收 ' + ev.bonus + ' 算力 / ' + ev.intel + ' 情报', 'g'); au.sfx('waveEnd'); break;
        case 'newEnemy': this.toast('新威胁登场：' + ev.name + ' — ' + (TD.ENEMIES[ev.type] || TD.BOSSES[ev.type]).brief, 'warn', 4.5); this.log('新威胁登场：' + ev.name, 'w'); au.sfx('newEnemy'); break;
        case 'boss': this.banner('BOSS · ' + ev.e.def.name, ev.e.def.brief); this.toast('Boss「' + ev.e.def.name + '」现身：' + ev.e.def.desc, 'boss', 6); this.log('Boss「' + ev.e.def.name + '」现身', 'b'); au.sfx('boss'); break;
        case 'bossPhase': this.toast(ev.e.def.name + ' 进入阶段 ' + ev.phase + '：' + (ev.e.type === 'zheying' ? (ev.phase === 2 ? '提权 · 护甲强化并放出木马' : '破坏 · 锁死前方运维环') : '生命降低，开始释放成群蠕虫'), 'boss', 5); this.log(ev.e.def.name + ' 进入阶段 ' + ev.phase, 'b'); au.sfx('bossPhase'); break;
        case 'bossSkill': this.toast(ev.e.def.name + ' 发动「' + ev.name + '」', 'boss', 3); this.log(ev.e.def.name + ' 发动「' + ev.name + '」', 'b'); au.sfx('bossSkill'); break;
        case 'warn':
          this.toast(ev.kind === 'flood' ? '预警：万傀的「洪峰」即将冲击节点「' + ev.node.name + '」' : (ev.kind === 'blackhole' ? '预警：蜃楼正在制造「路由黑洞」' : '预警：蛰影即将锁死前方一段运维环'), 'bad', 3.5);
          this.log('地形预警：' + (ev.kind === 'flood' ? '洪峰 → ' + ev.node.name : (ev.kind === 'blackhole' ? '路由黑洞' : '锁死运维环')), 'e'); au.sfx('warn'); break;
        case 'hazard':
          if (ev.on) { this.toast(ev.hazard.kind === 'blackhole' ? '路由黑洞生效：前方链路被截断，各入口改道' : '运维环被锁死：各入口路线重新收敛', 'bad', 3.5); au.sfx('blackhole'); }
          else this.toast(ev.hazard.kind === 'blackhole' ? '路由黑洞消退，道路恢复' : '锁死段解除，道路恢复', 'good');
          break;
        case 'node':
          nm = ev.node.name;
          if (ev.isolated) { this.log('节点「' + nm + '」已隔离', 'w'); au.sfx('isolate'); }
          else { this.toast('「' + nm + '」旁路直通，道路重新打开（' + TD.Sim.ISO_CD + ' 秒后可再次隔离）', 'warn', 3.5); this.log('节点「' + nm + '」恢复直通' + (ev.cause === 'destroyed' ? '（设备被摧毁）' : ''), 'e'); au.sfx('open'); }
          break;
        case 'routes':
          if (ev.cause === 'isolate' || ev.cause === 'open' || ev.cause === 'downgrade') {
            var txt = ev.changed.map(function (id) { return id + ' → 出口 ' + sim.routes[id].exit + '（' + sim.routes[id].cost + ' 格）'; }).join('，');
            this.toast('路线更新：' + txt, 'good', 3.5); this.log('改道：' + txt, 'g'); au.sfx('route');
          } else if (ev.cause === 'hazard') { this.log('改道：' + ev.changed.join('、') + ' 重新选择路线', 'g'); au.sfx('route'); }
          this.renderForecast();
          break;
        case 'leak': this.log(ev.e.def.name + ' 突破出口，中枢完整度 -' + ev.dmg, 'e'); au.sfx('leak'); if (ev.integrity <= 30 && ev.integrity > 0) this.toast('警报：中枢完整度仅剩 ' + Math.ceil(ev.integrity), 'bad'); break;
        case 'towerDown': this.toast(ev.tower.def.name + '被摧毁' + (ev.tower.node ? '，节点「' + ev.tower.node.name + '」恢复直通' : ''), 'bad'); this.log(ev.tower.def.name + ' 被摧毁', 'e'); au.sfx('boom'); if (this.sel && this.sel.ref === ev.tower) this._select(null); break;
        case 'isolatorDown': this.log('应急隔离器失效（' + (ev.cause === 'flood' ? '被洪峰冲毁' : '被摧毁') + '）', 'e'); au.sfx('boom'); break;
        case 'sold': this.log('撤下' + ev.tower.def.name + '，返还 ' + ev.refund + ' 算力', ''); break;
        case 'placed': this.log('部署' + ev.tower.def.name + (ev.tower.node ? ' 于节点「' + ev.tower.node.name + '」（节点隔离）' : ''), ''); break;
        case 'up': this.log(ev.tower.def.name + ' 升级至 Lv.2' + (ev.tower.branch ? ' · ' + ev.tower.def.branches[ev.tower.branch].name : ''), 'g'); break;
        case 'reject': this.toast(ev.reason, 'bad'); au.sfx('reject'); break;
        case 'encrypt': au.sfx('encrypt'); break;
        case 'shield': au.sfx('shield'); break;
        case 'shieldBreak': au.sfx('shieldBreak'); break;
        case 'item': this.log('投放道具：' + TD.ITEMS[ev.id].name, 'i'); break;
        case 'skill': this.log('释放技能：' + ev.tower.def.skill.name, 'g'); break;
        case 'copy': au.sfx('copy'); break;
        case 'reveal': au.sfx('reveal'); break;
        case 'boom': au.sfx(ev.kind === 'payload' ? 'payload' : 'boom'); if (ev.kind === 'payload') this.log('木马载荷释放，附近设备受损', 'e'); break;
        case 'packShield': au.sfx('shield'); break;
        case 'eAtk': au.sfx(ev.kind); break;
        case 'shot': au.sfx(ev.kind); break;
        case 'heal': au.sfx('heal'); break;
        case 'die': au.sfx(ev.e.boss ? 'bossDown' : 'die'); if (ev.e.boss) { this.banner('BOSS 已清除', ev.e.def.name + ' 被彻底瓦解'); this.log('Boss「' + ev.e.def.name + '」被消灭', 'g'); } break;
        case 'over': a.onGameOver(ev.win); au.sfx(ev.win ? 'win' : 'lose'); break;
      }
    }
  };

  /* ───────────── 结算：事件报告 ───────────── */
  UI.prototype.showReport = function (sim) {
    var s = sim.summary(), st = s.stats, win = s.win, h = '';
    var mm = Math.floor(s.time / 60), ss = Math.floor(s.time % 60);
    $('rep-time').textContent = '报告时间 ' + TD.pad2(mm) + ':' + TD.pad2(ss) + ' · 地图「' + s.map + '」';
    h += '<div class="rep-hd ' + (win ? 'win' : 'lose') + '">' + icon(win ? 'integrity' : 'lock', '') + '<h3>' + (win ? '防线守住了' : '防线失守') + '<small>' + (win ? '全部 ' + s.totalWaves + ' 波已击退，中枢完整度 ' + s.integrity + '%' : '中枢完整度归零，止步第 ' + s.wave + ' / ' + s.totalWaves + ' 波') + '</small></h3></div>';
    var cells = [['坚持波次', s.wave + ' / ' + s.totalWaves], ['中枢完整度', s.integrity + '%'], ['作战用时', TD.pad2(mm) + ':' + TD.pad2(ss)], ['消灭威胁', st.kills], ['突破出口', st.leaks], ['部署设备', st.built], ['设备损毁', st.lost], ['改道次数', st.reroutes], ['技能释放', st.skillUses], ['道具投放', st.itemUses], ['获得算力', Math.round(st.computeEarned)], ['获得情报', Math.round(st.intelEarned)]];
    h += '<div class="rep-grid">' + cells.map(function (c) { return '<div class="rep-cell"><small>' + c[0] + '</small><b>' + c[1] + '</b></div>'; }).join('') + '</div>';
    var kb = s.killBy, keys = Object.keys(kb), max = Math.max(1, Math.max.apply(null, keys.map(function (k) { return kb[k]; })));
    h += '<h3 style="padding-left:0"><span>各设备战果</span></h3><div class="rep-bars">';
    keys.sort(function (a, b) { return kb[b] - kb[a]; }).forEach(function (k) { var d = TD.TOWERS[k]; h += '<span>' + d.name + '</span><div class="bar" style="--c:' + d.color + '"><i style="width:' + (kb[k] / max * 100) + '%"></i></div><b>' + kb[k] + '</b>'; });
    if (!keys.length) h += '<span>—</span><div class="bar"></div><b>0</b>';
    h += '</div>';
    var note = win ? '事件结论：汐域防线在本次入侵中保持完整。' : '事件结论：防线在第 ' + s.wave + ' 波被突破。';
    if (st.lost >= 4) note += '设备损毁较多，修复进程与蜜罐的掩护可以延长节点与阻挡塔的寿命。';
    if (st.reroutes === 0) note += '本次未使用改道：隔离节点可以把流量导向火力更集中的路线。';
    else note += '本次共改道 ' + st.reroutes + ' 次，改道让 ' + st.reroutes + ' 次路线重新收敛。';
    if (st.leaks > 25) note += '突破出口的敌人偏多，试着把拦截器朝向流量最密集的方向。';
    h += '<div class="rep-note">' + note + '</div>';
    $('report-body').innerHTML = h;
    this.nav = []; this.show('report');
  };

  TD.UI = UI;
})(window);
