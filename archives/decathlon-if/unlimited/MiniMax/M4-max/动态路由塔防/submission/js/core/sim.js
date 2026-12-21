/* 动态路由塔防 · 战斗模拟（纯逻辑，不依赖 DOM / three.js，可在 Node 中运行） */
(function (g) {
  'use strict';
  var TD = g.TD = g.TD || {};
  var INF = 0x3fffffff;
  var ISO_CD = 10;      // 节点恢复直通后的再次隔离间隔（秒）
  var HOLD_T = 5;       // 交战中守住隔离节点，每隔多少秒获得 1 情报
  var SELL = 0.6;       // 撤下返还比例
  var PASSIVE = 2.6;    // 波次进行中每秒增长的算力

  function Sim(mapId, opts) {
    opts = opts || {};
    this.map = TD.MAP_BY_ID[mapId];
    if (!this.map) throw new Error('未知地图 ' + mapId);
    this.grid = new TD.Grid(this.map);
    this.rng = TD.RNG(opts.seed || this.map.seed);
    this.uid = 0;
    this.time = 0;
    this.compute = opts.compute != null ? opts.compute : this.map.start.c;
    this.intel = opts.intel != null ? opts.intel : this.map.start.i;
    this.maxIntegrity = 100;
    this.integrity = 100;
    this.wave = 0;
    this.waves = TD.parseWaves(this.map);
    this.totalWaves = this.waves.length;
    this.phase = 'prep';
    this.prepT = null;
    this.waveTime = 0;
    this.spawnQ = [];
    this.towers = [];
    this.enemies = [];
    this.pending = [];
    this.hazards = [];
    this.events = [];
    this.seen = {};
    this.itemCd = { isolator: 0, downgrade: 0, restore: 0 };
    this.autoStart = opts.autoStart !== false;
    this.fieldV = 0;
    this.stats = {
      kills: 0, leaks: 0, built: 0, lost: 0, reroutes: 0, towerDmg: 0, intelEarned: 0, computeEarned: 0,
      skillUses: 0, itemUses: 0, bossKilled: 0, time: 0, wavesCleared: 0
    };
    this.killBy = {};
    var N = this.grid.N, i;
    this.blocked = new Uint8Array(N);
    this.cost = new Int32Array(N);
    this.blockMap = new Array(N);
    this.towerAt = new Array(N);
    for (i = 0; i < N; i++) { this.blockMap[i] = null; this.towerAt[i] = null; }
    this.nodes = this.grid.nodes;
    for (i = 0; i < this.nodes.length; i++) {
      var nd = this.nodes[i];
      nd.isolated = false; nd.cooldown = 0; nd.tower = null; nd.isolator = null; nd.holdT = 0;
    }
    this.routes = {};
    this.recompute('init');
  }
  Sim.ISO_CD = ISO_CD; Sim.HOLD_T = HOLD_T; Sim.SELL = SELL;
  Sim.routeDiffers = function (a, b) {
    if (a.cells.length !== b.cells.length || a.exit !== b.exit) return true;
    for (var i = 0; i < a.cells.length; i++) if (a.cells[i] !== b.cells[i]) return true;
    return false;
  };

  Sim.prototype.emit = function (t, d) { d = d || {}; d.t = t; d.time = this.time; this.events.push(d); return d; };

  /* ───────────── 拓扑与路线 ───────────── */
  Sim.prototype.rebuildTopology = function (blocked, cost) {
    var N = this.grid.N, i, cells = this.grid.cells;
    for (i = 0; i < N; i++) { blocked[i] = 0; cost[i] = cells[i].type === 'old' ? 4 : 2; }
    for (i = 0; i < this.nodes.length; i++) if (this.nodes[i].isolated) blocked[this.nodes[i].idx] = 1;
    for (i = 0; i < this.hazards.length; i++) {
      var h = this.hazards[i];
      if (!h.active) continue;
      if (h.kind === 'downgrade') { for (var k = 0; k < h.cells.length; k++) cost[h.cells[k]] = 4; }
      else if (h.kind === 'blackhole' || h.kind === 'lock') { for (var k2 = 0; k2 < h.cells.length; k2++) blocked[h.cells[k2]] = 1; }
    }
  };

  Sim.prototype.routesFrom = function (f) {
    var out = {};
    for (var i = 0; i < this.grid.entries.length; i++) {
      var en = this.grid.entries[i];
      var cells = this.grid.route(f, en.idx);
      var last = cells[cells.length - 1];
      var reached = this.grid.cells[last].exit;
      out[en.id] = { cells: cells, exit: reached ? reached.id : null, exitIdx: reached ? reached.index : -1, cost: f.dist[en.idx] / 2 };
    }
    return out;
  };

  Sim.prototype.recompute = function (cause) {
    this.rebuildTopology(this.blocked, this.cost);
    this.field = this.grid.field(this.blocked, this.cost);
    var nr = this.routesFrom(this.field), changed = [];
    for (var id in nr) {
      var old = this.routes[id];
      if (old && Sim.routeDiffers(old, nr[id])) { changed.push(id); nr[id].prev = old.cells; }
      this.routes[id] = nr[id];
    }
    this.fieldV++;
    if (changed.length) { if (cause !== 'init') this.stats.reroutes++; this.emit('routes', { changed: changed, cause: cause }); }
    return changed;
  };

  /* 连通性检查：所有入口、所有场上地面敌人都必须有路可走 */
  Sim.prototype.connectivity = function (blocked, cost) {
    var f = this.grid.field(blocked, cost), sealed = [], i;
    for (i = 0; i < this.grid.entries.length; i++) {
      var en = this.grid.entries[i];
      if (f.dist[en.idx] >= INF) sealed.push({ x: en.x, z: en.z, kind: 'entry', label: '入口 ' + en.id + '「' + en.name + '」' });
    }
    for (i = 0; i < this.enemies.length; i++) {
      var e = this.enemies[i];
      if (e.dead || e.flying) continue;
      var ok = false, cands = [e.cell, e.next];
      for (var k = 0; k < 2; k++) {
        var c = cands[k];
        if (c >= 0 && !blocked[c] && f.dist[c] < INF) { ok = true; break; }
      }
      if (!ok) sealed.push({ x: e.x, z: e.z, kind: 'enemy', label: '场上的' + e.def.name });
    }
    return { ok: sealed.length === 0, sealed: sealed, field: f };
  };

  Sim.prototype.withBlocked = function (cells) {
    var b = new Uint8Array(this.blocked), i;
    for (i = 0; i < cells.length; i++) b[cells[i]] = 1;
    return b;
  };
  Sim.prototype.withCost = function (cells) {
    var c = new Int32Array(this.cost), i;
    for (i = 0; i < cells.length; i++) c[cells[i]] = 4;
    return c;
  };
  Sim.prototype.diffRoutes = function (f) {
    var nr = this.routesFrom(f);
    for (var id in nr) {
      var old = this.routes[id];
      nr[id].changed = !!(old && Sim.routeDiffers(old, nr[id]));
    }
    return nr;
  };

  /* 预览：隔离某个节点后的路线 */
  Sim.prototype.previewIsolate = function (nodeIdx) {
    var b = this.withBlocked([nodeIdx]);
    var r = this.connectivity(b, this.cost);
    return { ok: r.ok, sealed: r.sealed, routes: this.diffRoutes(r.field) };
  };
  /* 预览：协议降级后的路线 */
  Sim.prototype.downgradeCells = function (cellIdx) {
    var r = TD.ITEMS.downgrade.r, cells = this.grid.cells, out = [], c0 = cells[cellIdx];
    for (var i = 0; i < cells.length; i++) {
      var c = cells[i];
      if (c.type !== 'link') continue;
      if (TD.dist(c.x, c.z, c0.x, c0.z) <= r + 0.01) out.push(i);
    }
    return out;
  };
  Sim.prototype.previewDowngrade = function (cellIdx) {
    var cells = this.downgradeCells(cellIdx);
    if (!cells.length) return { ok: false, reason: '范围内没有可降级的链路', sealed: [], routes: this.diffRoutes(this.field), cells: cells };
    var f = this.grid.field(this.blocked, this.withCost(cells));
    return { ok: true, sealed: [], routes: this.diffRoutes(f), cells: cells };
  };

  /* ───────────── 塔 ───────────── */
  Sim.prototype.towerStats = function (type, level, branch) {
    var def = TD.TOWERS[type], s = {}, k;
    var base = (def.branches && level === 2) ? def.branches[branch].stats : def.levels[level - 1];
    for (k in base) s[k] = base[k];
    if (type === 'honeypot') { s.skillCd = branch === 'B' ? 14 : def.skill.cd; s.skillDur = branch === 'B' ? 6 : def.skill.dur; }
    if (type === 'repair') { s.skillCd = level === 2 ? 20 : def.skill.cd; s.skillShield = level === 2 ? 140 : def.skill.shield; s.skillDur = def.skill.dur; }
    return s;
  };

  Sim.prototype.checkPlace = function (type, cellIdx, skipCost) {
    var def = TD.TOWERS[type], grid = this.grid, cell = grid.cells[cellIdx];
    if (!cell) return { ok: false, reason: '超出地图范围' };
    if (def.place.indexOf(cell.type) < 0) {
      var where = { link: '链路', node: '交换节点', platform: '设备平台', old: '旧链路', entry: '入口', exit: '出口', obstacle: '障碍', 'void': '空地' }[cell.type];
      return { ok: false, reason: def.name + '不能部署在' + where + '上', cell: cellIdx };
    }
    if (this.towerAt[cellIdx]) return { ok: false, reason: '该位置已有设备', cell: cellIdx };
    if (cell.node && cell.node.isolator) return { ok: false, reason: '该节点已插入应急隔离器', cell: cellIdx };
    if (this.blocked[cellIdx] && cell.type === 'link') return { ok: false, reason: '该位置已被锁死', cell: cellIdx };
    if (!skipCost && this.compute < def.cost.c) return { ok: false, reason: '算力不足（需要 ' + def.cost.c + '）', cell: cellIdx };
    if (!skipCost && this.intel < def.cost.i) return { ok: false, reason: '情报不足（需要 ' + def.cost.i + '）', cell: cellIdx };
    if (cell.node) {
      if (cell.node.cooldown > 0) return { ok: false, reason: '「' + cell.node.name + '」旁路直通后需 ' + Math.ceil(cell.node.cooldown) + ' 秒才能再次隔离', cell: cellIdx, cooldown: true };
      var p = this.previewIsolate(cellIdx);
      if (!p.ok) return { ok: false, reason: '操作被拒：会封死' + p.sealed[0].label + '的路线', sealed: p.sealed, cell: cellIdx };
      return { ok: true, isolates: true, routes: p.routes, costC: def.cost.c, costI: def.cost.i, cell: cellIdx };
    }
    return { ok: true, isolates: false, routes: this.diffRoutes(this.field), costC: def.cost.c, costI: def.cost.i, cell: cellIdx };
  };

  Sim.prototype.place = function (type, cellIdx, facing) {
    var chk = this.checkPlace(type, cellIdx);
    if (!chk.ok) { this.emit('reject', chk); return chk; }
    var def = TD.TOWERS[type], cell = this.grid.cells[cellIdx];
    this.compute -= def.cost.c; this.intel -= def.cost.i;
    var st = this.towerStats(type, 1, null);
    var T = {
      id: ++this.uid, type: type, def: def, level: 1, branch: null, stats: st, cell: cellIdx, x: cell.x, z: cell.z,
      hp: st.hp, maxHp: st.hp, facing: facing || 0, aim: facing || 0, cd: 0, skillCd: 0, blocked: [], used: 0,
      encT: 0, shield: 0, shieldT: 0, jamT: 0, age: 0, investedC: def.cost.c, investedI: def.cost.i,
      kills: 0, dmg: 0, healed: 0, node: null, target: null, healTarget: null, healAcc: 0, scanT: 0, atkT: -9, hitT: -9, dead: false
    };
    this.towers.push(T);
    this.towerAt[cellIdx] = T;
    if (cell.node) { T.node = cell.node; cell.node.tower = T; this.isolateNode(cell.node, T); }
    this.rebuildBlocks();
    this.stats.built++;
    this.emit('placed', { tower: T });
    return { ok: true, tower: T };
  };

  Sim.prototype.rebuildBlocks = function () {
    var N = this.grid.N, i;
    for (i = 0; i < N; i++) this.blockMap[i] = null;
    for (i = 0; i < this.towers.length; i++) {
      var T = this.towers[i];
      if (T.dead) continue;
      if (T.type === 'firewall' && T.node) {
        var nb = this.grid.nb[T.node.idx];
        for (var k = 0; k < nb.length; k++) if (!this.blockMap[nb[k]]) this.blockMap[nb[k]] = T;
      } else if (T.type === 'firewall' || T.type === 'honeypot') {
        this.blockMap[T.cell] = T;
      }
    }
  };

  Sim.prototype.upgradeCost = function (T) {
    if (T.level >= 2) return null;
    if (T.def.branches) return T.def.branches.A.cost;
    return T.def.up;
  };
  Sim.prototype.checkUpgrade = function (T, branch) {
    if (T.level >= 2) return { ok: false, reason: '已达最高等级' };
    var cost = T.def.branches ? T.def.branches[branch].cost : T.def.up;
    if (this.compute < cost.c) return { ok: false, reason: '算力不足（需要 ' + cost.c + '）' };
    if (this.intel < cost.i) return { ok: false, reason: '情报不足（需要 ' + cost.i + '）' };
    return { ok: true, cost: cost };
  };
  Sim.prototype.upgrade = function (T, branch) {
    var chk = this.checkUpgrade(T, branch);
    if (!chk.ok) { this.emit('reject', chk); return chk; }
    var cost = chk.cost;
    this.compute -= cost.c; this.intel -= cost.i;
    T.investedC += cost.c; T.investedI += cost.i;
    T.level = 2;
    if (T.def.branches) T.branch = branch;
    var st = this.towerStats(T.type, 2, T.branch), k;
    for (k in st) T.stats[k] = st[k];
    var d = st.hp - T.maxHp;
    T.maxHp = st.hp; T.hp = st.hp;
    this.emit('up', { tower: T });
    return { ok: true, tower: T };
  };

  Sim.prototype.sellValue = function (T) { return Math.floor(T.investedC * SELL); };
  Sim.prototype.sell = function (T) {
    if (T.dead) return { ok: false, reason: '设备已不存在' };
    var v = this.sellValue(T);
    this.compute += v;
    this.removeTower(T, 'sold');
    this.emit('sold', { tower: T, refund: v });
    return { ok: true, refund: v };
  };

  Sim.prototype.removeTower = function (T, cause) {
    if (T.dead) return;
    T.dead = true; T.hp = 0; T.cause = cause;
    var i = this.towers.indexOf(T);
    if (i >= 0) this.towers.splice(i, 1);
    if (this.towerAt[T.cell] === T) this.towerAt[T.cell] = null;
    var es = this.enemies.slice();
    for (i = 0; i < es.length; i++) {
      var e = es[i];
      if (e.blockedBy === T) this.releaseBlock(e);
      if (e.lure === T) { e.lure = null; if (e.intent === 'lure') this.dropIntent(e); }
      if (e.trapBy === T) { e.trapBy = null; e.trapDps = 0; }
    }
    if (T.node) this.openNode(T.node, cause);
    if (T.type === 'honeypot' && T.stats.boom) this.boom(T.x, T.z, T.stats.boomR, T.stats.boom, T);
    this.rebuildBlocks();
    if (cause === 'destroyed') this.stats.lost++;
  };

  Sim.prototype.destroyTower = function (T, cause) {
    this.removeTower(T, cause || 'destroyed');
    this.emit('towerDown', { tower: T, cause: cause || 'destroyed' });
  };

  Sim.prototype.damageTower = function (T, dmg, src, kind) {
    if (T.dead || dmg <= 0) return 0;
    var dealt = dmg;
    if (T.shield > 0) {
      var a = Math.min(T.shield, dmg);
      T.shield -= a; dmg -= a; dealt = a;
      if (T.shield <= 0) { T.shield = 0; T.shieldT = 0; this.emit('shieldBreak', { tower: T }); }
      if (dmg <= 0) { this.emit('towerHit', { tower: T, src: src, dmg: dealt, kind: kind, absorbed: true }); return 0; }
    }
    T.hp -= dmg; T.hitT = this.time;
    this.stats.towerDmg += dmg;
    this.emit('towerHit', { tower: T, src: src, dmg: dmg + dealt, kind: kind, absorbed: false });
    if (T.hp <= 0) {
      if (T.isIsolator) { this.openNode(T.node, 'destroyed'); this.emit('isolatorDown', { node: T.node, cause: 'destroyed' }); }
      else this.destroyTower(T, 'destroyed');
    }
    return dealt;
  };

  Sim.prototype.healTower = function (T, amount) {
    if (T.dead) return;
    var before = T.hp;
    T.hp = Math.min(T.maxHp, T.hp + amount);
    return T.hp - before;
  };
  Sim.prototype.encryptTower = function (T, dur) {
    if (T.dead || T.type === 'honeypot') return;
    T.encT = Math.max(T.encT, dur);
    this.emit('encrypt', { tower: T });
  };

  /* 技能 */
  Sim.prototype.checkSkill = function (T) {
    if (!T.def.skill) return { ok: false, reason: '该设备没有主动技能' };
    if (T.encT > 0) return { ok: false, reason: '设备被加密，无法释放技能' };
    if (T.skillCd > 0) return { ok: false, reason: '技能冷却中（' + Math.ceil(T.skillCd) + ' 秒）' };
    return { ok: true };
  };
  Sim.prototype.castSkill = function (T) {
    var chk = this.checkSkill(T);
    if (!chk.ok) { this.emit('reject', chk); return chk; }
    var i, e, targets = [];
    if (T.type === 'honeypot') {
      for (i = 0; i < this.enemies.length; i++) {
        e = this.enemies[i];
        if (e.dead || e.flying || e.boss) continue;
        if (e.lure === T || e.blockedBy === T || TD.dist(e.x, e.z, T.x, T.z) <= 1.7) {
          e.stunT = Math.max(e.stunT, T.stats.skillDur); e.trapBy = T; e.trapDps = T.stats.trapDps || 0;
          targets.push(e);
        }
      }
      T.skillCd = T.stats.skillCd;
      this.emit('skill', { tower: T, kind: 'trap', targets: targets });
    } else if (T.type === 'repair') {
      for (i = 0; i < this.towers.length; i++) {
        var o = this.towers[i];
        if (o.dead || TD.dist(o.x, o.z, T.x, T.z) > T.stats.range + 0.01) continue;
        o.shield = T.stats.skillShield; o.shieldT = T.stats.skillDur;
        var wasEnc = o.encT > 0;
        o.encT = 0;
        targets.push(o);
        this.emit('shield', { tower: o, from: T, cleansed: wasEnc });
      }
      T.skillCd = T.stats.skillCd;
      this.emit('skill', { tower: T, kind: 'redundancy', targets: targets });
    }
    this.stats.skillUses++;
    return { ok: true, targets: targets };
  };

  /* ───────────── 道具 ───────────── */
  Sim.prototype.checkItem = function (id, cellIdx) {
    var def = TD.ITEMS[id], cell = this.grid.cells[cellIdx];
    if (!cell) return { ok: false, reason: '超出地图范围' };
    if (this.itemCd[id] > 0) return { ok: false, reason: def.name + '冷却中（' + Math.ceil(this.itemCd[id]) + ' 秒）' };
    if (id === 'isolator') {
      if (cell.type !== 'node') return { ok: false, reason: '应急隔离器只能插入交换节点', cell: cellIdx };
      if (cell.node.isolated) return { ok: false, reason: '该节点已被隔离', cell: cellIdx };
      if (cell.node.cooldown > 0) return { ok: false, reason: '「' + cell.node.name + '」旁路直通后需 ' + Math.ceil(cell.node.cooldown) + ' 秒才能再次隔离', cell: cellIdx, cooldown: true };
      if (this.intel < def.cost) return { ok: false, reason: '情报不足（需要 ' + def.cost + '）' };
      var p = this.previewIsolate(cellIdx);
      if (!p.ok) return { ok: false, reason: '操作被拒：会封死' + p.sealed[0].label + '的路线', sealed: p.sealed, cell: cellIdx };
      return { ok: true, routes: p.routes, cost: def.cost, res: def.res, cell: cellIdx };
    }
    if (id === 'downgrade') {
      if (cell.type !== 'link' && cell.type !== 'old' && cell.type !== 'node') return { ok: false, reason: '协议降级需要投放在链路附近', cell: cellIdx };
      if (this.intel < def.cost) return { ok: false, reason: '情报不足（需要 ' + def.cost + '）' };
      var cells = this.downgradeCells(cellIdx);
      if (!cells.length) return { ok: false, reason: '范围内没有可降级的链路', cell: cellIdx };
      var pd = this.previewDowngrade(cellIdx);
      return { ok: true, routes: pd.routes, cells: cells, cost: def.cost, res: def.res, cell: cellIdx };
    }
    if (id === 'restore') {
      var T = this.towerAt[cellIdx];
      if (!T) return { ok: false, reason: '备份还原需要选择一座塔', cell: cellIdx };
      if (this.compute < def.cost) return { ok: false, reason: '算力不足（需要 ' + def.cost + '）' };
      if (T.hp >= T.maxHp && T.encT <= 0) return { ok: false, reason: '该设备完好且未被加密', cell: cellIdx };
      return { ok: true, tower: T, cost: def.cost, res: def.res, cell: cellIdx };
    }
    return { ok: false, reason: '未知道具' };
  };
  Sim.prototype.useItem = function (id, cellIdx) {
    var chk = this.checkItem(id, cellIdx), def = TD.ITEMS[id];
    if (!chk.ok) { this.emit('reject', chk); return chk; }
    if (def.res === 'i') this.intel -= def.cost; else this.compute -= def.cost;
    this.itemCd[id] = def.cd;
    this.stats.itemUses++;
    if (id === 'isolator') {
      var node = this.grid.cells[cellIdx].node;
      var iso = { isIsolator: true, id: ++this.uid, node: node, x: node.x, z: node.z, hp: def.hp, maxHp: def.hp, t: def.dur, dur: def.dur, shield: 0, encT: 0, type: 'isolator', hitT: -9, dead: false };
      node.isolator = iso;
      this.emit('item', { id: id, cell: cellIdx, node: node, isolator: iso });
      this.isolateNode(node, iso);
    } else if (id === 'downgrade') {
      var hz = { id: ++this.uid, kind: 'downgrade', cells: chk.cells, warn: 0, t: def.dur, dur: def.dur, active: true, cx: this.grid.cells[cellIdx].x, cz: this.grid.cells[cellIdx].z, r: def.r };
      this.hazards.push(hz);
      this.emit('item', { id: id, cell: cellIdx, cells: chk.cells, hazard: hz });
      this.recompute('downgrade');
      this.revealOnCost();
    } else if (id === 'restore') {
      var T = chk.tower;
      this.healTower(T, T.maxHp * def.heal);
      var was = T.encT > 0;
      T.encT = 0;
      this.emit('item', { id: id, cell: cellIdx, tower: T, cleansed: was });
    }
    return { ok: true };
  };

  /* ───────────── 节点 ───────────── */
  Sim.prototype.isolateNode = function (node, src) {
    node.isolated = true; node.src = src; node.holdT = 0;
    this.recompute('isolate');
    this.emit('node', { node: node, isolated: true });
  };
  Sim.prototype.openNode = function (node, cause) {
    if (!node.isolated) return;
    node.isolated = false; node.tower = null; node.isolator = null; node.src = null; node.cooldown = ISO_CD;
    this.recompute('open');
    this.emit('node', { node: node, isolated: false, cause: cause });
  };

  /* ───────────── 波次 ───────────── */
  Sim.prototype.hpScale = function () {
    var w = this.wave;
    return this.map.hpBase * (1 + 0.11 * w + 0.011 * w * w);
  };
  Sim.prototype.startWave = function () {
    if (this.phase !== 'prep') return { ok: false, reason: '当前不在备战阶段' };
    this.phase = 'wave'; this.waveTime = 0; this.prepT = null;
    var list = this.waves[this.wave], q = [], i, k;
    for (i = 0; i < list.length; i++) {
      var grp = list[i];
      for (k = 0; k < grp.count; k++) q.push({ t: grp.delay + k * grp.gap, entry: grp.entry, type: grp.type, boss: grp.boss });
    }
    q.sort(function (a, b) { return a.t - b.t; });
    this.spawnQ = q;
    this.emit('wave', { wave: this.wave, flood: this.map.floodWave === this.wave + 1 });
    return { ok: true };
  };
  Sim.prototype.endWave = function () {
    var bonus = 45 + 7 * (this.wave + 1);
    this.compute += bonus; this.stats.computeEarned += bonus;
    this.intel += 10; this.stats.intelEarned += 10;
    this.stats.wavesCleared++;
    this.emit('waveEnd', { wave: this.wave, bonus: bonus, intel: 10 });
    this.wave++;
    if (this.wave >= this.totalWaves) {
      this.phase = 'won';
      this.stats.time = this.time;
      this.emit('over', { win: true });
    } else {
      this.phase = 'prep';
      this.prepT = this.autoStart ? 14 : null;
    }
  };
  Sim.prototype.forecast = function (wi) { return TD.forecast(this.map, wi == null ? this.wave : wi, this.waves); };

  Sim.prototype.spawnEnemy = function (entryId, type, opts) {
    opts = opts || {};
    var def = type === 'boss' ? TD.BOSSES[opts.boss] : TD.ENEMIES[type];
    var en = null, i;
    for (i = 0; i < this.grid.entries.length; i++) if (this.grid.entries[i].id === entryId) en = this.grid.entries[i];
    if (!en) return null;
    var mul = opts.hpMul != null ? opts.hpMul : (type === 'boss' ? 1 : this.hpScale());
    var e = {
      id: ++this.uid, type: type === 'boss' ? opts.boss : type, boss: type === 'boss', def: def, name: def.name,
      maxHp: Math.round(def.hp * mul), hp: 0, speed: def.speed * (opts.speedMul || 1), block: def.block, leak: def.leak,
      rewardC: def.rewardC, rewardI: def.rewardI || 0, flying: !!def.flying,
      x: en.x, z: en.z, cell: en.idx, next: -1, t: 0, dirX: 0, dirZ: 1, moving: true,
      intent: 'move', blockedBy: null, stopT: 1, lure: null, lpath: null, lp: 0, siege: null, spath: null, sp: 0, needPath: false,
      disguised: !!def.disguised, revealed: !def.disguised, latent: false, armor: 1,
      shield: 0, slowT: 0, slowMul: 1, stunT: 0, trapBy: null, trapDps: 0,
      atkCd: 0.4 + this.rng() * 0.6, auraCd: 1, canCopy: type === 'worm', copied: false,
      age: 0, hitT: -9, atkT: -9, fv: this.fieldV, dead: false, leaked: false, jit: (((this.uid * 37) % 9) / 8 - 0.5) * 0.26,
      skillT: 0, phase: 1, spawnT: 0, slamCd: 2, steps: 0, isCopy: !!opts.isCopy
    };
    e.hp = e.maxHp;
    if (opts.atCell != null) { e.cell = opts.atCell; e.x = this.grid.cells[e.cell].x; e.z = this.grid.cells[e.cell].z; }
    if (e.boss) this.initBoss(e);
    if (e.flying) {
      var rt = this.routes[entryId];
      var ex = this.grid.exits[rt && rt.exitIdx >= 0 ? rt.exitIdx : 0];
      e.fx = this.grid.cells[e.cell].x; e.fz = this.grid.cells[e.cell].z;
      e.tx = ex.x; e.tz = ex.z; e.ft = 0;
      e.flen = Math.max(0.5, TD.dist(e.fx, e.fz, e.tx, e.tz));
      e.exitIdx = ex.index;
    } else {
      e.next = this.chooseNext(e);
      this.placeEnemy(e);
    }
    this.enemies.push(e);
    if (!this.seen[e.type]) { this.seen[e.type] = true; this.emit('newEnemy', { type: e.type, name: def.name, boss: e.boss }); }
    this.emit('spawn', { e: e });
    return e;
  };

  /* ───────────── 敌人 ───────────── */
  Sim.prototype.reveal = function (e, cause) {
    if (e.revealed) return;
    e.revealed = true; e.disguised = false; e.latent = false;
    this.emit('reveal', { e: e, cause: cause });
  };
  Sim.prototype.revealOnCost = function () {
    for (var i = 0; i < this.enemies.length; i++) {
      var e = this.enemies[i];
      if (e.dead || e.flying || e.revealed) continue;
      if (e.cell >= 0 && this.cost[e.cell] > 2) this.reveal(e, 'old');
    }
  };
  Sim.prototype.targetable = function (e) {
    if (e.dead) return false;
    if (e.type === 'trojan' && !e.revealed) return false;
    if (e.latent && !e.revealed) return false;
    return true;
  };
  Sim.prototype.distLeft = function (e) {
    if (e.flying) return (e.flen - e.ft) * 2;
    var c = e.cell >= 0 ? e.cell : 0;
    if (e.intent !== 'move') return this.field.dist[c] + 4;
    if (e.next >= 0) return this.field.dist[e.next] + (1 - e.t) * (this.cost[c] >> 1);
    return this.field.dist[c];
  };
  Sim.prototype.turnBack = function (e) {
    var o = e.cell; e.cell = e.next; e.next = o; e.t = 1 - e.t;
  };
  Sim.prototype.releaseBlock = function (e) {
    var T = e.blockedBy;
    if (T) {
      var i = T.blocked.indexOf(e);
      if (i >= 0) T.blocked.splice(i, 1);
      T.used = Math.max(0, T.used - e.block);
    }
    e.blockedBy = null; e.stopT = 1;
  };
  Sim.prototype.dropIntent = function (e) {
    e.intent = 'move'; e.lure = null; e.siege = null; e.lpath = null; e.spath = null; e.needPath = false;
    if (!e.blockedBy && !e.flying) {
      if (e.next >= 0 && this.blocked[e.next]) this.turnBack(e);
      else if (e.next < 0) e.next = this.chooseNext(e);
    }
  };
  Sim.prototype.setPath = function (e, path, key) {
    e[key + 'path'] = path; e[key + 'p'] = 0; e.needPath = false;
    if (e.next < 0 || e.t === 0) {
      e.next = path.length ? path[0] : -1;
      if (path.length) e[key + 'p'] = 1;
    } else if (path.length === 0) {
      this.turnBack(e);
    } else if (path[0] === e.next) {
      e[key + 'p'] = 1;
    } else if (path[0] === e.cell) {
      this.turnBack(e); e[key + 'p'] = 1;
    } else {
      e.needPath = true;
    }
  };
  /* 诱敌：让会攻塔的地面敌人转向蜜罐 */
  Sim.prototype.lure = function (e, H) {
    if (e.blockedBy) this.releaseBlock(e);
    var hc = H.cell, nb = this.grid.nb[hc], b = this.withBlocked([hc]), self = this;
    var path = this.grid.bfs(e.cell, function (c) { return nb.indexOf(c) >= 0; }, b, 12);
    if (path == null) return false;
    e.intent = 'lure'; e.lure = H; e.siege = null;
    this.setPath(e, path, 'l');
    return true;
  };
  /* 洪泛团：寻找附近被隔离的节点 */
  Sim.prototype.findSiege = function (e) {
    var reach = e.def.strike.reach, best = null, bestLen = 1e9, self = this;
    for (var i = 0; i < this.nodes.length; i++) {
      var nd = this.nodes[i];
      if (!nd.isolated || (!nd.tower && !nd.isolator)) continue;
      if (TD.dist(e.x, e.z, nd.x, nd.z) > reach) continue;
      var path;
      if (e.cell === nd.idx) path = [];
      else {
        var nb = this.grid.nb[nd.idx], b = this.withBlocked([nd.idx]);
        path = this.grid.bfs(e.cell, function (c) { return nb.indexOf(c) >= 0; }, b, reach + 2);
        if (path == null || path.length > reach) continue;
      }
      if (path.length < bestLen) { bestLen = path.length; best = { node: nd, path: path }; }
    }
    return best;
  };

  Sim.prototype.chooseNext = function (e) {
    var c = e.cell, f = this.field, grid = this.grid;
    if (e.intent === 'lure' || e.intent === 'siege') {
      var key = e.intent === 'lure' ? 'l' : 's', path = e[key + 'path'];
      if (e.needPath) {
        var target = e.intent === 'lure' ? e.lure : e.siege;
        if (!target) { this.dropIntent(e); return this.chooseNext(e); }
        var res = e.intent === 'lure' ? this.lurePath(e, target) : this.siegePath(e, target);
        if (res == null) { this.dropIntent(e); return this.chooseNext(e); }
        path = res; e[key + 'path'] = res; e[key + 'p'] = 0; e.needPath = false;
      }
      if (!path) { this.dropIntent(e); return this.chooseNext(e); }
      var p = e[key + 'p'];
      if (p >= path.length) return -1;
      e[key + 'p'] = p + 1;
      return path[p];
    }
    var n = f.next[c];
    if (n < 0 || this.blocked[n]) {
      if (this.blocked[c]) {
        var best = -1, bd = INF, list = grid.nb[c];
        for (var k = 0; k < list.length; k++) {
          var q = list[k];
          if (!this.blocked[q] && f.dist[q] < bd) { bd = f.dist[q]; best = q; }
        }
        n = best;
      } else n = -1;
    }
    return n;
  };
  Sim.prototype.lurePath = function (e, H) {
    var nb = this.grid.nb[H.cell], b = this.withBlocked([H.cell]);
    return this.grid.bfs(e.cell, function (c) { return nb.indexOf(c) >= 0; }, b, 12);
  };
  Sim.prototype.siegePath = function (e, nd) {
    if (e.cell === nd.idx) return [];
    var nb = this.grid.nb[nd.idx], b = this.withBlocked([nd.idx]);
    return this.grid.bfs(e.cell, function (c) { return nb.indexOf(c) >= 0; }, b, e.def.strike.reach + 2);
  };

  /* 地形变化后，场上敌人从当前位置重新寻路 */
  Sim.prototype.repath = function (e) {
    if (e.flying) return;
    if (e.intent === 'lure') {
      if (!e.lure || e.lure.dead) { this.dropIntent(e); return; }
      var lp = this.lurePath(e, e.lure);
      if (lp == null) { this.dropIntent(e); return; }
      this.setPath(e, lp, 'l');
    } else if (e.intent === 'siege') {
      if (!e.siege || !e.siege.isolated) { this.dropIntent(e); return; }
      var sp = this.siegePath(e, e.siege);
      if (sp == null) { this.dropIntent(e); return; }
      this.setPath(e, sp, 's');
    } else if (!e.blockedBy) {
      if (e.next >= 0 && this.blocked[e.next]) this.turnBack(e);
      else if (e.next < 0) e.next = this.chooseNext(e);
    }
  };

  Sim.prototype.onArrive = function (e) {
    var c = e.cell, cell = this.grid.cells[c];
    if (cell.type === 'exit' && e.intent === 'move') { this.leak(e); return; }
    if (cell.type === 'node' && !this.blocked[c]) {
      if (e.type === 'worm' && e.canCopy && !e.copied) { e.copied = true; this.copyWorm(e, c); }
    }
    if (this.cost[c] > 2 && !e.revealed && (e.def.disguised || e.latent)) this.reveal(e, 'old');
    if (e.boss) {
      var T = this.towerAt[c];
      if (T && !T.dead) { e.atkT = this.time; this.damageTower(T, 130, e, 'slam'); }
    }
  };
  Sim.prototype.copyWorm = function (e, cellIdx) {
    var en = null, i;
    for (i = 0; i < this.grid.entries.length; i++) if (this.grid.entries[i].idx === e.cell) en = this.grid.entries[i];
    var copy = {
      id: ++this.uid, type: 'worm', boss: false, def: e.def, name: e.def.name,
      maxHp: Math.round(e.maxHp * 0.5), hp: 0, speed: e.speed, block: 1, leak: e.def.leak, rewardC: 2, rewardI: 0, flying: false,
      x: e.x, z: e.z, cell: cellIdx, next: -1, t: 0, dirX: e.dirX, dirZ: e.dirZ, moving: true,
      intent: 'move', blockedBy: null, stopT: 1, lure: null, lpath: null, lp: 0, siege: null, spath: null, sp: 0, needPath: false,
      disguised: false, revealed: true, latent: false, armor: 1, shield: 0, slowT: 0, slowMul: 1, stunT: 0, trapBy: null, trapDps: 0,
      atkCd: 0.6, auraCd: 1, canCopy: false, copied: true, age: 0, hitT: -9, atkT: -9, fv: this.fieldV, dead: false, leaked: false,
      jit: (((this.uid * 37) % 9) / 8 - 0.5) * 0.26, skillT: 0, phase: 1, spawnT: 0, slamCd: 2, steps: 0, isCopy: true, bornT: this.time
    };
    copy.hp = copy.maxHp;
    copy.next = this.chooseNext(copy);
    this.enemies.push(copy);
    this.emit('copy', { e: copy, src: e, node: this.grid.cells[cellIdx].node });
    this.emit('spawn', { e: copy, copy: true });
    return copy;
  };

  Sim.prototype.leak = function (e) {
    if (e.leaked || e.dead) return;
    e.leaked = true; e.dead = true; e.cause = 'leak';
    if (e.blockedBy) this.releaseBlock(e);
    this.integrity = Math.max(0, this.integrity - e.leak);
    this.stats.leaks++;
    this.emit('leak', { e: e, dmg: e.leak, integrity: this.integrity });
    if (this.integrity <= 0 && this.phase !== 'lost' && this.phase !== 'won') {
      this.phase = 'lost'; this.stats.time = this.time;
      this.emit('over', { win: false });
    }
  };

  Sim.prototype.damageEnemy = function (e, dmg, src, kind) {
    if (e.dead || dmg <= 0) return 0;
    var d = dmg;
    if (e.shield > 0) {
      var a = Math.min(e.shield, d);
      e.shield -= a; d -= a;
      if (e.shield <= 0) { e.shield = 0; this.emit('shieldBreak', { e: e }); }
      if (d <= 0) { e.hitT = this.time; return 0; }
    }
    d *= e.armor;
    e.hp -= d; e.hitT = this.time;
    if (src && src.stats) src.dmg = (src.dmg || 0) + d;
    if (e.hp <= 0) this.killEnemy(e, src, kind);
    return d;
  };
  Sim.prototype.killEnemy = function (e, src, kind) {
    if (e.dead) return;
    e.dead = true; e.cause = 'kill';
    if (e.blockedBy) this.releaseBlock(e);
    this.stats.kills++;
    this.compute += e.rewardC; this.stats.computeEarned += e.rewardC;
    if (e.rewardI) { this.intel += e.rewardI; this.stats.intelEarned += e.rewardI; this.emit('intel', { x: e.x, z: e.z, n: e.rewardI, why: 'kill' }); }
    if (src && src.stats) src.kills = (src.kills || 0) + 1;
    if (src && src.type) this.killBy[src.type] = (this.killBy[src.type] || 0) + 1;
    var payload = e.type === 'trojan' && !e.revealed && (kind === 'sandbox' || kind === 'boom' || kind === 'trap' || kind === 'pierce');
    this.emit('die', { e: e, kind: kind, src: src, payload: payload });
    if (payload) this.boom(e.x, e.z, e.def.payload.r, e.def.payload.dmg, null, 'payload');
    if (e.boss) {
      this.stats.bossKilled++;
      this.emit('bossDown', { e: e });
    }
  };
  /* 范围爆炸：伤害塔（payload）或敌人（boom） */
  Sim.prototype.boom = function (x, z, r, dmg, src, kind) {
    var i, e, T;
    kind = kind || 'boom';
    this.emit('boom', { x: x, z: z, r: r, kind: kind });
    if (kind === 'payload') {
      for (i = 0; i < this.towers.length; i++) {
        T = this.towers[i];
        if (!T.dead && TD.dist(T.x, T.z, x, z) <= r) this.damageTower(T, dmg, null, 'payload');
      }
      for (i = 0; i < this.nodes.length; i++) {
        var iso = this.nodes[i].isolator;
        if (iso && TD.dist(iso.x, iso.z, x, z) <= r) { this.damageTower(iso, dmg, null, 'payload'); }
      }
    } else {
      for (i = 0; i < this.enemies.length; i++) {
        e = this.enemies[i];
        if (!e.dead && !e.flying && TD.dist(e.x, e.z, x, z) <= r) this.damageEnemy(e, dmg, src, 'boom');
      }
    }
  };

  Sim.prototype.placeEnemy = function (e) {
    var cells = this.grid.cells, c = cells[e.cell], nx, nz, dx, dz;
    if (e.next >= 0) { nx = cells[e.next].x; nz = cells[e.next].z; } else { nx = c.x; nz = c.z; }
    dx = nx - c.x; dz = nz - c.z;
    if (dx !== 0 || dz !== 0) { e.dirX = dx; e.dirZ = dz; }
    var off = e.jit;
    if (e.blockedBy) {
      var list = e.blockedBy.blocked, k = list.indexOf(e), n = list.length;
      off = TD.clamp((k - (n - 1) / 2) * 0.27, -0.62, 0.62);
    }
    e.x = c.x + dx * e.t - e.dirZ * off;
    e.z = c.z + dz * e.t + e.dirX * off;
  };

  Sim.prototype.updateEnemy = function (e, dt) {
    if (e.dead) return;
    e.age += dt;
    if (e.slowT > 0) e.slowT -= dt;
    if (e.stunT > 0) {
      e.stunT -= dt; e.moving = false;
      if (e.trapBy && !e.trapBy.dead && e.trapDps) this.damageEnemy(e, e.trapDps * dt, e.trapBy, 'trap');
      if (e.stunT <= 0) { e.trapBy = null; e.trapDps = 0; }
      return;
    }
    if (e.boss) { this.updateBoss(e, dt); if (e.dead) return; }
    if (e.flying) {
      this.enemyAttack(e, dt);
      if (e.dead) return;
      e.ft += e.speed * (e.slowT > 0 ? e.slowMul : 1) * dt;
      e.moving = true;
      var k = Math.min(1, e.ft / e.flen);
      e.x = e.fx + (e.tx - e.fx) * k; e.z = e.fz + (e.tz - e.fz) * k;
      e.dirX = (e.tx - e.fx) / e.flen; e.dirZ = (e.tz - e.fz) / e.flen;
      if (k >= 1) this.leak(e);
      return;
    }
    if (e.fv !== this.fieldV) { e.fv = this.fieldV; this.repath(e); }
    this.enemyAttack(e, dt);
    if (e.dead) return;
    if (e.intent === 'move' && !e.blockedBy && !e.boss && e.def.strike) {
      e.scanT = (e.scanT || 0) - dt;
      if (e.scanT <= 0) {
        e.scanT = 0.6;
        var s = this.findSiege(e);
        if (s) { e.intent = 'siege'; e.siege = s.node; this.setPath(e, s.path, 's'); }
      }
    }
    if (e.intent === 'siege' && (!e.siege || !e.siege.isolated)) this.dropIntent(e);
    if (e.intent === 'lure' && (!e.lure || e.lure.dead)) this.dropIntent(e);

    if (e.blockedBy) {
      var T = e.blockedBy;
      if (T.dead || (T.type !== 'firewall' && T.type !== 'honeypot')) this.releaseBlock(e);
      else if (e.t < e.stopT) {
        var sp = e.speed / (this.cost[e.cell] >> 1) * (e.slowT > 0 ? e.slowMul : 1);
        e.t = Math.min(e.stopT, e.t + sp * dt); e.moving = true;
      } else e.moving = false;
      this.placeEnemy(e);
      return;
    }
    if (e.next < 0) {
      e.next = this.chooseNext(e);
      if (e.next < 0) { e.moving = false; this.placeEnemy(e); return; }
      this.tryBlock(e);
      if (e.blockedBy) { this.placeEnemy(e); return; }
    }
    var v = e.speed / (this.cost[e.cell] >> 1) * (e.slowT > 0 ? e.slowMul : 1);
    e.t += v * dt; e.moving = true;
    if (e.t >= 1) {
      e.cell = e.next; e.t = 0; e.steps++;
      this.onArrive(e);
      if (e.dead) return;
      e.next = this.chooseNext(e);
      if (e.next >= 0) this.tryBlock(e);
    }
    this.placeEnemy(e);
  };

  Sim.prototype.tryBlock = function (e) {
    var T = this.blockMap[e.next];
    if (!T || T.dead) return false;
    if (T.used + e.block > T.stats.cap) return false;
    T.blocked.push(e); T.used += e.block;
    e.blockedBy = T; e.stopT = 0.44;
    if (e.type === 'trojan' && !e.revealed) this.reveal(e, 'block');
    return true;
  };

  Sim.prototype.enemyAttack = function (e, dt) {
    var def = e.def, i;
    e.atkCd -= dt;
    if (def.aura) {
      e.auraCd -= dt;
      if (e.auraCd <= 0) {
        e.auraCd = def.aura.cd;
        var got = 0, targets = [];
        for (i = 0; i < this.enemies.length && got < def.aura.max; i++) {
          var o = this.enemies[i];
          if (o === e || o.dead || o.shield > 0 || o.boss) continue;
          if (TD.dist(o.x, o.z, e.x, e.z) <= def.aura.r) {
            o.shield = Math.round(def.aura.shield * Math.sqrt(e.maxHp / def.hp));
            targets.push(o); got++;
          }
        }
        if (targets.length) this.emit('packShield', { e: e, targets: targets });
      }
    }
    if (e.atkCd > 0) return;
    var T = null, kind = 'melee';
    if (e.intent === 'lure' && e.lure && !e.lure.dead) {
      var H = e.lure, d = TD.dist(e.x, e.z, H.x, H.z);
      if (def.melee || def.strike) { if (d <= 1.7) { T = H; kind = def.strike ? 'strike' : 'melee'; } }
      else if (def.ranged) { if (d <= def.ranged.range) { T = H; kind = 'ransom'; } }
    } else if (def.melee) {
      if (e.blockedBy && !e.blockedBy.dead) { T = e.blockedBy; kind = 'melee'; }
    } else if (def.strike) {
      if (e.blockedBy && !e.blockedBy.dead) { T = e.blockedBy; kind = 'strike'; }
      else if (e.intent === 'siege' && e.siege && e.siege.isolated) {
        var nd = e.siege;
        if (TD.dist(e.x, e.z, nd.x, nd.z) <= 1.7) { T = nd.tower || nd.isolator; kind = 'strike'; }
      }
    } else if (def.ranged) {
      var best = 1e9, R = def.ranged.range;
      for (i = 0; i < this.towers.length; i++) {
        var tw = this.towers[i];
        if (tw.dead) continue;
        var dd = TD.dist(tw.x, tw.z, e.x, e.z);
        if (dd > R) continue;
        var score = dd - (tw.type === 'honeypot' ? 100 : 0) - (tw === e.blockedBy ? 50 : 0);
        if (score < best) { best = score; T = tw; }
      }
      kind = 'ransom';
    }
    if (!T || T.dead) { if (e.atkCd < -0.3) e.atkCd = 0.15; return; }
    var dmg, cd;
    if (kind === 'melee') { dmg = def.melee.dmg; cd = def.melee.cd; }
    else if (kind === 'strike') { dmg = def.strike.dmg; cd = def.strike.cd; }
    else { dmg = def.ranged.dmg; cd = def.ranged.cd; }
    e.atkCd = cd; e.atkT = this.time;
    this.emit('eAtk', { e: e, target: T, kind: kind, dmg: dmg });
    this.damageTower(T, dmg, e, kind);
    if (kind === 'ransom') this.encryptTower(T, def.ranged.encrypt);
    if (kind === 'melee' || kind === 'strike') {
      if (T.stats && T.stats.reflect) this.damageEnemy(e, dmg * T.stats.reflect, T, 'reflect');
      if (T.stats && T.stats.thorns) this.damageEnemy(e, T.stats.thorns, T, 'thorns');
    }
  };

  /* ───────────── Boss ───────────── */
  Sim.prototype.initBoss = function (e) {
    e.phase = 1; e.skillT = e.type === 'wankui' ? 5 : (e.type === 'shenlou' ? 4 : 99); e.skill2T = 3; e.slamCd = 2;
    if (e.type === 'zheying') { e.latent = true; e.revealed = false; }
    this.emit('boss', { e: e });
  };
  Sim.prototype.setBossPhase = function (e, ph) {
    if (e.phase >= ph) return;
    e.phase = ph;
    if (e.type === 'zheying') {
      if (ph === 2) { e.armor = 0.6; e.latent = false; e.revealed = true; e.skill2T = 2; }
      if (ph === 3) { e.skillT = 1.5; }
    }
    if (ph === 2) e.skill2T = 1.5;
    this.emit('bossPhase', { e: e, phase: ph });
  };
  Sim.prototype.bossPathAhead = function (e, from, count) {
    // 沿 Boss 当前路线向前取 count 个可通行格
    var out = [], c = e.next >= 0 ? e.next : e.cell, guard = 0;
    if (e.t < 0.5 && e.next >= 0) c = e.next; else if (e.t < 0.5) c = e.cell;
    while (out.length < count && guard++ < 30) {
      var f = this.field;
      if (c < 0 || f.next[c] < 0) break;
      c = f.next[c];
      out.push(c);
    }
    return out;
  };
  Sim.prototype.tryHazard = function (e, kind, cells, warn, dur) {
    if (!cells.length) return false;
    var b = this.withBlocked(cells);
    var r = this.connectivity(b, this.cost);
    if (!r.ok) return false;
    var nr = this.routesFrom(r.field), changes = false;
    for (var id in nr) {
      var old = this.routes[id];
      if (Sim.routeDiffers(old, nr[id])) { changes = true; break; }
    }
    if (!changes) return false;
    var hz = { id: ++this.uid, kind: kind, cells: cells, warn: warn, warnDur: warn, t: dur, dur: dur, active: false, boss: e };
    this.hazards.push(hz);
    this.emit('warn', { kind: kind, cells: cells, dur: warn, boss: e });
    return true;
  };
  Sim.prototype.updateBoss = function (e, dt) {
    var def = e.def, i, T;
    // 通用：重击附近最近的塔
    e.slamCd -= dt;
    if (e.slamCd <= 0) {
      e.slamCd = def.slam.cd;
      var best = null, bd = def.slam.range;
      for (i = 0; i < this.towers.length; i++) {
        T = this.towers[i];
        if (T.dead) continue;
        var d = TD.dist(T.x, T.z, e.x, e.z);
        if (d <= bd) { bd = d; best = T; }
      }
      for (i = 0; i < this.nodes.length; i++) {
        var iso = this.nodes[i].isolator;
        if (iso && TD.dist(iso.x, iso.z, e.x, e.z) <= bd) { bd = TD.dist(iso.x, iso.z, e.x, e.z); best = iso; }
      }
      if (best) { e.atkT = this.time; this.emit('eAtk', { e: e, target: best, kind: 'slam', dmg: def.slam.dmg }); this.damageTower(best, def.slam.dmg, e, 'slam'); }
    }
    var frac = e.hp / e.maxHp;
    if (e.type === 'wankui') {
      e.skillT -= dt;
      if (e.skillT <= 0) {
        e.skillT = 9;
        var target = null, bdist = 1e9;
        for (i = 0; i < this.nodes.length; i++) {
          var nd = this.nodes[i];
          if (!nd.isolated || (!nd.tower && !nd.isolator)) continue;
          var dn = TD.dist(nd.x, nd.z, e.x, e.z);
          if (dn < bdist) { bdist = dn; target = nd; }
        }
        if (target) {
          var hz = { id: ++this.uid, kind: 'flood', node: target, cells: [target.idx], warn: 2.5, warnDur: 2.5, t: 0, dur: 0, active: false, boss: e };
          this.hazards.push(hz);
          this.emit('warn', { kind: 'flood', cells: [target.idx], node: target, dur: 2.5, boss: e });
        }
      }
      if (frac < 0.55) {
        this.setBossPhase(e, 2);
        e.skill2T -= dt;
        if (e.skill2T <= 0) {
          e.skill2T = 7;
          this.bossSpawn(e, 'worm', 4);
          this.emit('bossSkill', { e: e, name: '傀儡增殖' });
        }
      }
    } else if (e.type === 'shenlou') {
      e.skillT -= dt;
      if (e.skillT <= 0) {
        e.skillT = 10;
        var ahead = this.bossPathAhead(e, 2, 9), cells = this.grid.cells;
        for (i = 2; i < ahead.length; i++) {
          var c = cells[ahead[i]];
          if (c.type !== 'link' && c.type !== 'old') continue;
          if (this.towerAt[c.idx]) continue;
          if (this.tryHazard(e, 'blackhole', [c.idx], 3, 9)) break;
        }
      }
      if (frac < 0.55) {
        this.setBossPhase(e, 2);
        e.skill2T -= dt;
        if (e.skill2T <= 0) {
          e.skill2T = 9;
          var hit = [];
          for (i = 0; i < this.towers.length; i++) {
            T = this.towers[i];
            if (!T.dead && TD.dist(T.x, T.z, e.x, e.z) <= 4.5) { var had = T.shield > 0; T.shield = 0; T.shieldT = 0; T.jamT = 6; hit.push(T); this.emit('jam', { tower: T, had: had }); }
          }
          this.emit('bossSkill', { e: e, name: '路由风暴', targets: hit });
        }
      }
    } else if (e.type === 'zheying') {
      if (frac < 0.66) this.setBossPhase(e, 2);
      if (frac < 0.33) this.setBossPhase(e, 3);
      if (e.phase >= 2) {
        e.skill2T -= dt;
        if (e.skill2T <= 0) {
          e.skill2T = 6.5;
          this.bossSpawn(e, 'trojan', 2);
          this.emit('bossSkill', { e: e, name: '提权' });
        }
      }
      if (e.phase >= 3) {
        e.skillT -= dt;
        if (e.skillT <= 0) {
          e.skillT = 13;
          var path = this.bossPathAhead(e, 1, 6), cells3 = this.grid.cells;
          for (i = 1; i + 2 < path.length + 1 && i < path.length; i++) {
            var seg = path.slice(i, i + 3);
            if (seg.length < 3) break;
            var ok = true;
            for (var k = 0; k < 3; k++) { var cc = cells3[seg[k]]; if (cc.type !== 'link' && cc.type !== 'node' && cc.type !== 'old') ok = false; if (this.towerAt[seg[k]] && cells3[seg[k]].type === 'link') ok = false; }
            if (!ok) continue;
            if (this.tryHazard(e, 'lock', seg, 3, 12)) break;
          }
        }
      }
    }
  };
  Sim.prototype.bossSpawn = function (e, type, n) {
    var mul = this.hpScale() * 0.8, ids = ['A', 'B', 'C'];
    for (var i = 0; i < n; i++) {
      var en = null, k;
      for (k = 0; k < this.grid.entries.length; k++) if (this.grid.entries[k].idx === e.cell) en = this.grid.entries[k];
      var opts = { atCell: e.cell, hpMul: mul };
      if (!en) opts.entry = ids[i % ids.length];
      var s = this.spawnEnemy(en ? en.id : ids[i % ids.length], type, opts);
      if (s && !s.flying) { s.jit = (i - (n - 1) / 2) * 0.3; this.placeEnemy(s); }
    }
  };

  /* ───────────── 塔的更新 ───────────── */
  Sim.prototype.updateTower = function (T, dt) {
    if (T.encT > 0) T.encT -= dt;
    if (T.shieldT > 0) { T.shieldT -= dt; if (T.shieldT <= 0) T.shield = 0; }
    if (T.jamT > 0) T.jamT -= dt;
    if (T.skillCd > 0) T.skillCd -= dt;
    if (T.cd > 0) T.cd -= dt * (T.jamT > 0 ? 0.6 : 1);
    T.age += dt;
    if (T.encT > 0) { T.target = null; T.healTarget = null; return; }
    var st = T.stats, i, e, d2, r2;
    if (T.type === 'firewall') {
      if (T.cd <= 0 && T.blocked.length) {
        var self = this, list = T.blocked.slice();
        list.sort(function (a, b) { return self.distLeft(a) - self.distLeft(b); });
        var hits = [];
        for (i = 0; i < list.length && hits.length < st.hits; i++) { hits.push(list[i]); this.damageEnemy(list[i], st.dmg, T, 'firewall'); }
        T.cd = st.cd; T.atkT = this.time;
        this.emit('shot', { tower: T, kind: 'firewall', targets: hits });
      }
    } else if (T.type === 'honeypot') {
      T.scanT -= dt;
      if (T.scanT <= 0) {
        T.scanT = 0.3;
        for (i = 0; i < this.enemies.length; i++) {
          e = this.enemies[i];
          if (e.dead || e.flying || e.boss || e.intent === 'lure') continue;
          var df = e.def;
          if (!df.melee && !df.strike && !df.ranged) continue;
          if (e.stunT > 0) continue;
          if (TD.dist(e.x, e.z, T.x, T.z) <= st.taunt) {
            if (this.lure(e, T)) this.emit('lured', { e: e, tower: T });
          }
        }
      }
    } else if (T.type === 'interceptor') {
      r2 = st.range * st.range;
      var best = null, bl = INF, half = st.half * Math.PI / 180, cosHalf = Math.cos(half);
      var fx = Math.cos(T.facing), fz = Math.sin(T.facing);
      for (i = 0; i < this.enemies.length; i++) {
        e = this.enemies[i];
        if (!this.targetable(e)) continue;
        var dx = e.x - T.x, dz = e.z - T.z;
        d2 = dx * dx + dz * dz;
        if (d2 > r2) continue;
        var dl = Math.sqrt(d2);
        if (dl > 0.55) { if ((dx * fx + dz * fz) / dl < cosHalf) continue; }
        var left = this.distLeft(e);
        if (left < bl) { bl = left; best = e; }
      }
      T.target = best;
      if (best) {
        T.aim = Math.atan2(best.z - T.z, best.x - T.x);
        if (T.cd <= 0) {
          T.cd = st.cd; T.atkT = this.time;
          var kind = T.branch === 'A' ? 'pierce' : (T.branch === 'B' ? 'suppress' : 'bolt');
          var targets = [best];
          if (st.pierce) {
            var ux = Math.cos(T.aim), uz = Math.sin(T.aim), L = st.range + 1.0, cand = [];
            for (i = 0; i < this.enemies.length; i++) {
              e = this.enemies[i];
              if (e === best || e.dead) continue;
              var px = e.x - T.x, pz = e.z - T.z;
              var al = px * ux + pz * uz;
              if (al < 0.3 || al > L) continue;
              var perp = Math.abs(px * uz - pz * ux);
              if (perp <= 0.5) cand.push({ e: e, al: al });
            }
            cand.sort(function (a, b) { return a.al - b.al; });
            for (i = 0; i < cand.length && targets.length < st.pierce; i++) targets.push(cand[i].e);
          }
          this.emit('shot', { tower: T, kind: kind, targets: targets, aim: T.aim });
          for (i = 0; i < targets.length; i++) {
            var dm = st.dmg * Math.pow(0.85, i);
            this.damageEnemy(targets[i], dm, T, i === 0 ? 'interceptor' : 'pierce');
            if (st.slow && !targets[i].dead) { targets[i].slowT = st.slowDur; targets[i].slowMul = 1 - st.slow; }
          }
        }
      }
    } else if (T.type === 'sandbox') {
      r2 = st.range * st.range;
      var any = false, hits = [], inRange = [];
      for (i = 0; i < this.enemies.length; i++) {
        e = this.enemies[i];
        if (e.dead || e.flying) continue;
        d2 = TD.dist2(e.x, e.z, T.x, T.z);
        if (d2 > r2) continue;
        inRange.push(e);
        if (!any) any = true;
      }
      T.target = any ? inRange[0] : null;
      if (T.cd <= 0 && any) {
        T.cd = st.cd; T.atkT = this.time;
        // 范围攻击先于检测结算：未显形就被这一击消灭的木马会释放载荷
        for (i = 0; i < inRange.length; i++) {
          e = inRange[i];
          if (e.dead) continue;
          var dm2 = st.dmg * (st.bonus && e.revealed ? 1 + st.bonus : 1);
          hits.push(e);
          this.damageEnemy(e, dm2, T, 'sandbox');
        }
        this.emit('shot', { tower: T, kind: 'sandbox', targets: hits });
      }
      // 检测：范围内伪装或潜伏的目标显形
      for (i = 0; i < inRange.length; i++) {
        e = inRange[i];
        if (!e.dead && !e.revealed && (e.def.disguised || e.latent)) this.reveal(e, 'sandbox');
      }
    } else if (T.type === 'repair') {
      r2 = st.range * st.range;
      var low = null, lf = 0.999;
      for (i = 0; i < this.towers.length; i++) {
        var o = this.towers[i];
        if (o === T || o.dead) continue;
        if (TD.dist2(o.x, o.z, T.x, T.z) > r2) continue;
        var f = o.hp / o.maxHp;
        if (f < lf) { lf = f; low = o; }
      }
      for (i = 0; i < this.nodes.length; i++) {
        var iso = this.nodes[i].isolator;
        if (!iso || TD.dist2(iso.x, iso.z, T.x, T.z) > r2) continue;
        var fi = iso.hp / iso.maxHp;
        if (fi < lf) { lf = fi; low = iso; }
      }
      T.healTarget = low;
      if (low) {
        var amt = this.healTower(low, st.heal * dt * (T.jamT > 0 ? 0.6 : 1)) || 0;
        T.healed += amt;
        T.healAcc += dt;
        if (T.healAcc >= 0.5) { T.healAcc = 0; T.atkT = this.time; this.emit('heal', { tower: T, target: low }); }
      }
    }
  };

  /* ───────────── 主循环 ───────────── */
  Sim.prototype.update = function (dt) {
    if (this.phase === 'won' || this.phase === 'lost') { this.time += dt; return; }
    this.time += dt;
    var i;
    for (i in this.itemCd) if (this.itemCd[i] > 0) this.itemCd[i] = Math.max(0, this.itemCd[i] - dt);
    for (i = 0; i < this.nodes.length; i++) if (this.nodes[i].cooldown > 0) this.nodes[i].cooldown = Math.max(0, this.nodes[i].cooldown - dt);

    // 临时地形：预警 → 生效 → 消退
    var topo = false;
    for (i = this.hazards.length - 1; i >= 0; i--) {
      var h = this.hazards[i];
      if (!h.active) {
        h.warn -= dt;
        if (h.warn <= 0) {
          h.active = true;
          if (h.kind === 'flood') {
            var nd = h.node;
            this.emit('bossSkill', { e: h.boss, name: '洪峰', node: nd });
            if (nd.isolated) {
              if (nd.isolator) { this.openNode(nd, 'destroyed'); this.emit('isolatorDown', { node: nd, cause: 'flood' }); }
              else if (nd.tower) { var T = nd.tower; this.emit('floodHit', { node: nd, tower: T }); this.damageTower(T, 240, h.boss, 'flood'); }
            }
            this.hazards.splice(i, 1);
          } else {
            this.emit('hazard', { hazard: h, on: true });
            topo = true;
          }
        }
      } else {
        h.t -= dt;
        if (h.t <= 0) { this.hazards.splice(i, 1); this.emit('hazard', { hazard: h, on: false }); topo = true; }
      }
    }
    if (topo) { this.recompute('hazard'); if (topo) this.revealOnCost(); }

    if (this.phase === 'wave') {
      this.waveTime += dt;
      this.compute += PASSIVE * dt;
      while (this.spawnQ.length && this.spawnQ[0].t <= this.waveTime) {
        var s = this.spawnQ.shift();
        this.spawnEnemy(s.entry, s.type, { boss: s.boss });
      }
      // 交战中守住隔离节点获得情报
      var fighting = this.enemies.length > 0;
      for (i = 0; i < this.nodes.length; i++) {
        var node = this.nodes[i];
        if (!node.isolated || !node.tower || !fighting) continue;
        node.holdT += dt;
        if (node.holdT >= HOLD_T) {
          node.holdT = 0; this.intel += 1; this.stats.intelEarned += 1;
          this.emit('intel', { x: node.x, z: node.z, n: 1, why: 'hold', node: node });
        }
      }
    } else if (this.phase === 'prep' && this.prepT != null) {
      this.prepT -= dt;
      if (this.prepT <= 0) this.startWave();
    }

    var es = this.enemies.slice();
    for (i = 0; i < es.length; i++) this.updateEnemy(es[i], dt);
    var ts = this.towers.slice();
    for (i = 0; i < ts.length; i++) this.updateTower(ts[i], dt);

    // 清理
    var dead = 0;
    for (i = 0; i < this.enemies.length; i++) if (this.enemies[i].dead) dead++;
    if (dead) this.enemies = this.enemies.filter(function (e) { return !e.dead; });
    if (this.towers.some(function (t) { return t.dead; })) this.towers = this.towers.filter(function (t) { return !t.dead; });

    if (this.phase === 'wave' && !this.spawnQ.length && !this.enemies.length) this.endWave();
  };

  Sim.prototype.summary = function () {
    return {
      map: this.map.name, win: this.phase === 'won', wave: Math.min(this.wave + (this.phase === 'won' ? 0 : 1), this.totalWaves), totalWaves: this.totalWaves,
      integrity: Math.ceil(this.integrity), time: this.time, stats: this.stats, killBy: this.killBy
    };
  };

  TD.Sim = Sim;
})(typeof window !== 'undefined' ? window : globalThis);
