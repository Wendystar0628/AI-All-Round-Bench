/* 网络安全攻防战 · 战斗与路由模拟核心（不依赖 DOM / Three.js，完全确定性） */
(function (global) {
  'use strict';
  const CG = global.CG || (global.CG = {});
  const C = CG.CONFIG;

  const DIRS = [[-1, 0], [0, -1], [1, 0], [0, 1]]; // left, up, right, down
  const WALKABLE = { lane: 1, old: 1, node: 1, entrance: 1, exit: 1 };
  const GROUND_BLOCK_TYPES = { firewall: 1, gateway: 1 };

  function makeRng(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function hashKey(k) {
    let h = 2166136261;
    for (let i = 0; i < k.length; i++) { h ^= k.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }

  function cellKey(x, z) { return x + ',' + z; }
  function parseKey(k) { const p = k.split(','); return { x: +p[0], z: +p[1] }; }
  function dist2(ax, az, bx, bz) { const dx = ax - bx, dz = az - bz; return dx * dx + dz * dz; }

  class GameEngine {
    constructor(mapDef, opts) {
      this.C = C;
      this.events = [];
      this.eventSeq = 0;
      this.logSeq = 0;
      this._honeypotScanAcc = 0;
      this._floodScanAcc = 0;
      this._packerAcc = 0;
      this._repairFxAcc = 0;
      this._lureFxAcc = 0;
      this.init(mapDef, opts || {});
    }

    /* ------------------------------------------------------------------ */
    /* 初始化                                                              */
    /* ------------------------------------------------------------------ */
    init(mapDef, opts) {
      opts = opts || {};
      const state = {
        mapId: mapDef.id, mapDef: mapDef, mapIndex: mapDef.index,
        W: mapDef.rows[0].length, H: mapDef.rows.length,
        cells: new Map(), entrances: [], exits: [], nodes: [], platforms: [],
        entranceByKey: {}, exitByKey: {}, nodeByKey: {},
        phase: 'prep', paused: false, isDemo: !!opts.isDemo, demoId: opts.demoId || null, exportMode: false,
        simTime: 0, waveTime: 0, waveIndex: 0, waveActive: false, wave: null, waveSpawns: [], allSpawned: false,
        prepTime: opts.prepTime != null ? opts.prepTime : 18, prepMax: opts.prepTime != null ? opts.prepTime : 18,
        speed: 1, resources: { compute: mapDef.startCompute, intel: mapDef.startIntel },
        integrity: mapDef.integrity, maxIntegrity: mapDef.integrity,
        towers: new Map(), enemies: new Map(), isolators: new Map(), downgrades: new Map(), bossBlocks: new Map(),
        telegraphs: [],
        nodeCooldown: {},
        itemReadyAt: {}, itemPreviews: null,
        routes: {}, routeVersion: 0, routePreviewVersion: 0,
        bossIdsNow: [],
        scenarioSpawns: [], scenarioSpawnIdx: 0,
        accCompute: 0, accHold: 0, holdNodes: 0,
        stats: {
          playTime: 0, killsTotal: 0, killsByType: {}, leaks: 0, towersBuilt: 0, towersLost: 0, towersSold: 0,
          upgrades: 0, skillsUsed: 0, itemsUsed: 0, reroutes: 0, computeEarned: 0, intelEarned: 0,
          damageDealt: 0, damageTaken: 0, shieldAbsorbed: 0, wavesCleared: 0, bossKills: 0,
          barricadesHeld: 0, clones: 0, payloads: 0, towersRepaired: 0, leaksByType: {}
        },
        logs: [], warnings: [],
        nextId: 1,
        rng: makeRng(hashKey(mapDef.id) ^ 0x51f15e + (opts.seed || 0)),
        gameOverEmitted: false
      };
      this.state = state;
      this._parseMap(mapDef.rows, state);
      state.cells.forEach((c) => {
        if (c.type === 'entrance') { state.entranceByKey[c.key] = c; state.entrances.push(c); }
        else if (c.type === 'exit') { state.exitByKey[c.key] = c; state.exits.push(c); }
        else if (c.type === 'node') { state.nodeByKey[c.key] = c; state.nodes.push(c); }
        else if (c.type === 'platform') { state.platforms.push(c); }
      });
      state.nodeList = state.nodes.slice().sort((a, b) => a.z - b.z || a.x - b.x);
      state.entrances.sort((a, b) => (a.id < b.id ? -1 : 1));
      state.exits.sort((a, b) => (a.id < b.id ? -1 : 1));
      state.towers = new Map(); state.enemies = new Map(); state.isolators = new Map();
      state.downgrades = new Map(); state.bossBlocks = new Map();
      state.itemReadyAt = {};
      C.ITEM_ORDER.forEach((id) => { state.itemReadyAt[id] = 0; });
      state.logs = []; state.warnings = [];
      this.events = []; this.eventSeq = 0; this.logSeq = 0;
      this.initRoutes(true);
      this.log('守护进程已接入' + mapDef.name + '，正在同步链路状态。', 'sys');
      if (!opts.isDemo) this.log('准备阶段：观察流量预报，拖放部署阵列，或等待下一波自动开始。', 'info');
      state.phase = opts.phase || 'prep';
      if (opts.isDemo) { state.phase = 'wave'; state.waveActive = true; state.allSpawned = false; state.wave = mapDef.waves[Math.min(mapDef.waves.length - 1, opts.waveIndex || 0)]; state.waveIndex = opts.waveIndex || 0; }
      return this;
    }

    _parseMap(rows, state) {
      for (let z = 0; z < rows.length; z++) {
        for (let x = 0; x < rows[z].length; x++) {
          const ch = rows[z][x];
          let type = null;
          if (ch === 'L') type = 'lane';
          else if (ch === 'O') type = 'old';
          else if (ch === 'N') type = 'node';
          else if (ch === 'P') type = 'platform';
          else if (ch === 'A' || ch === 'B' || ch === 'C') type = 'entrance';
          else if (ch === 'X' || ch === 'Y') type = 'exit';
          if (!type) continue;
          const c = {
            x: x, z: z, key: cellKey(x, z), ch: ch, type: type,
            id: ch === 'A' || ch === 'B' || ch === 'C' || ch === 'X' || ch === 'Y' ? ch : null,
            walkable: !!WALKABLE[type], nodeName: state.mapDef.nodeNames ? state.mapDef.nodeNames[cellKey(x, z)] || '' : ''
          };
          state.cells.set(c.key, c);
        }
      }
    }

    reset(mapDef, opts) { return this.init(mapDef, opts); }

    /* ------------------------------------------------------------------ */
    /* 日志与事件                                                          */
    /* ------------------------------------------------------------------ */
    log(text, level) {
      const s = this.state;
      const item = { t: s ? s.simTime : 0, text: text, level: level || 'info', seq: ++this.logSeq };
      if (s) { s.logs.push(item); if (s.logs.length > 120) s.logs.splice(0, s.logs.length - 120); }
      this.emit('log', { text: text, level: item.level, logSeq: item.seq });
      return item;
    }

    emit(type, data) {
      const ev = Object.assign({ type: type, t: this.state ? this.state.simTime : 0, seq: ++this.eventSeq }, data || {});
      this.events.push(ev);
      if (this.events.length > 1200) this.events.splice(0, this.events.length - 900);
      return ev;
    }

    addCompute(n, reason) {
      n = Math.round(n);
      if (!n) return 0;
      const s = this.state;
      s.resources.compute += n; s.stats.computeEarned += n;
      return n;
    }

    addIntel(n, reason) {
      n = Math.round(n);
      if (!n) return 0;
      const s = this.state;
      s.resources.intel += n; s.stats.intelEarned += n;
      return n;
    }

    /* ------------------------------------------------------------------ */
    /* 路由与寻路                                                          */
    /* ------------------------------------------------------------------ */
    isBlockedNodeKey(key, blocked) { return blocked && blocked.has(key); }

    getBlockedSet(extraIso, extraBlocks) {
      const s = this.state;
      const set = new Set();
      for (const t of s.towers.values()) {
        if (t.alive && t.cellType === 'node' && GROUND_BLOCK_TYPES[t.type]) set.add(t.key);
      }
      for (const iso of s.isolators.values()) {
        if (iso.alive) set.add(iso.key);
      }
      for (const b of s.bossBlocks.values()) {
        if (b.alive !== false) for (const k of b.cells) set.add(k);
      }
      if (extraIso) { if (typeof extraIso === 'string') set.add(extraIso); else for (const k of extraIso) set.add(k); }
      if (extraBlocks) for (const k of extraBlocks) set.add(k);
      return set;
    }

    getOldSet(extraOld) {
      const s = this.state;
      const set = new Set();
      s.cells.forEach((c, k) => { if (c.type === 'old') set.add(k); });
      for (const d of s.downgrades.values()) {
        if (d.alive !== false && d.expiresAt > s.simTime) for (const k of d.cells) set.add(k);
      }
      if (extraOld) for (const k of extraOld) set.add(k);
      return set;
    }

    findPath(startKey, blocked, oldSet, opts) {
      opts = opts || {};
      const s = this.state;
      const start = s.cells.get(startKey);
      if (!start || !WALKABLE[start.type]) return null;
      const dist = new Map();
      const prev = new Map();
      const visited = new Set();
      dist.set(startKey, 0);
      const targetKeys = opts.toKey ? null : null;
      let best = null, bestD = Infinity;
      while (true) {
        let cur = null, cd = Infinity;
        for (const entry of dist) {
          const k = entry[0], d = entry[1];
          if (visited.has(k)) continue;
          if (d < cd - 1e-9 || (Math.abs(d - cd) <= 1e-9 && (cur === null || k < cur))) { cur = k; cd = d; }
        }
        if (cur === null) break;
        visited.add(cur);
        const c = s.cells.get(cur);
        if (opts.toKey) {
          if (cur === opts.toKey) { best = cur; bestD = cd; break; }
        } else if (c.type === 'exit') {
          best = cur; bestD = cd; break;
        }
        for (let di = 0; di < DIRS.length; di++) {
          const nx = c.x + DIRS[di][0], nz = c.z + DIRS[di][1], nk = cellKey(nx, nz);
          const nc = s.cells.get(nk);
          if (!nc || !WALKABLE[nc.type]) continue;
          if (blocked.has(nk)) {
            if (!(opts.toKey && nk === opts.toKey)) continue;
            else continue;
          }
          if (visited.has(nk)) continue;
          let cost = 10;
          if (nc.type === 'node') cost = 8;
          if (nc.type === 'old' || oldSet.has(nk)) cost = 18;
          const nd = cd + cost;
          if (!dist.has(nk) || nd < dist.get(nk) - 1e-9) {
            dist.set(nk, nd);
            prev.set(nk, cur);
          }
        }
      }
      if (best === null) return null;
      const path = [best];
      while (path[path.length - 1] !== startKey) {
        const p = prev.get(path[path.length - 1]);
        if (p == null) return null;
        path.push(p);
      }
      path.reverse();
      const exitCell = s.cells.get(best);
      return { path: path, dist: bestD, exitKey: best, exitId: opts.toKey ? (exitCell.id || null) : exitCell.id, toKey: best };
    }

    pathToCell(startKey, targetKey, blocked, oldSet) {
      return this.findPath(startKey, blocked, oldSet, { toKey: targetKey });
    }

    routeToAnyExitFromCell(cellKeyValue, blocked, oldSet) {
      return this.findPath(cellKeyValue, blocked, oldSet);
    }

    computeAllRoutes(blocked, oldSet) {
      const s = this.state;
      const routes = {};
      let ok = true;
      for (const ent of s.entrances) {
        const p = this.findPath(ent.key, blocked, oldSet);
        if (!p) { ok = false; continue; }
        routes[ent.id] = { entrance: ent.id, exitId: p.exitId, exitKey: p.exitKey, path: p.path, dist: p.dist };
      }
      return { ok: ok, routes: routes };
    }

    initRoutes(silent) {
      const s = this.state;
      const blocked = this.getBlockedSet(), oldSet = this.getOldSet();
      const res = this.computeAllRoutes(blocked, oldSet);
      s.routes = res.routes || {};
      s.routeVersion++;
      return res;
    }

    getEnemyAnchorCell(e) {
      if (!e) return null;
      if (e.flying) return null;
      if (e.curKey && this.state.cells.has(e.curKey)) return e.curKey;
      return null;
    }

    chooseEnemyReturnCell(e, blocked, oldSet) {
      const s = this.state;
      // Try curKey first
      if (e.curKey) {
        const c = s.cells.get(e.curKey);
        if (c && WALKABLE[c.type] && !blocked.has(e.curKey)) {
          const p = this.findPath(e.curKey, blocked, oldSet);
          if (p) return { key: e.curKey, path: p };
        }
      }
      // Scan walkable cells by Euclidean distance
      let best = null, bestScore = Infinity;
      s.cells.forEach((c, k) => {
        if (!WALKABLE[c.type] || blocked.has(k)) return;
        const d = dist2(e.x, e.z, c.x, c.z);
        if (d < bestScore) {
          const p = this.findPath(k, blocked, oldSet);
          if (p) { bestScore = d; best = { key: k, path: p }; }
        }
      });
      return best;
    }

    evaluateChange(change) {
      change = change || {};
      const s = this.state;
      const blocked = this.getBlockedSet();
      if (change.isoNode) blocked.add(change.isoNode);
      if (change.blockCells) for (const k of change.blockCells) blocked.add(k);
      const oldSet = this.getOldSet();
      if (change.oldCells) for (const k of change.oldCells) oldSet.add(k);
      const res = this.computeAllRoutes(blocked, oldSet);
      const blockedEntrances = [];
      const changes = [];
      let anyChanged = false;
      for (const ent of s.entrances) {
        const prev = s.routes[ent.id];
        const next = res.routes[ent.id];
        if (!next) { blockedEntrances.push(ent.id); continue; }
        const prevSig = prev ? prev.path.join('>') : '';
        const nextSig = next.path.join('>');
        const changed = !prev || prevSig !== nextSig || prev.exitId !== next.exitId;
        if (changed) anyChanged = true;
        changes.push({
          entrance: ent.id, changed: changed, prevExit: prev ? prev.exitId : null, exitId: next.exitId,
          prevPath: prev ? prev.path.slice() : null, path: next.path.slice(), dist: next.dist
        });
      }
      const blockedEnemies = [];
      const seenAnchors = {};
      for (const e of s.enemies.values()) {
        if (e.dead || e.flying) continue;
        if (e.mode === 'lured' || e.mode === 'assault' || e.mode === 'returning') {
          // off-road units only need some reachable passable cell to rejoin
          let found = false;
          s.cells.forEach((c, k) => {
            if (found || !WALKABLE[c.type] || blocked.has(k)) return;
            if (dist2(e.x, e.z, c.x, c.z) > 25) return;
            if (this.findPath(k, blocked, oldSet)) found = true;
          });
          if (!found) blockedEnemies.push({ id: e.id, kind: e.kind, key: e.curKey || '' });
          continue;
        }
        const anchors = [e.curKey, e.nextKey].filter(Boolean);
        let ok = false;
        for (const a of anchors) {
          if (seenAnchors[a]) { ok = true; break; }
          // Start cell itself may be blocked (standing on a node being isolated): allow leaving it.
          const cell = s.cells.get(a);
          if (!cell || !WALKABLE[cell.type]) continue;
          if (this.findPath(a, blocked, oldSet)) { seenAnchors[a] = true; ok = true; break; }
        }
        if (!ok) blockedEnemies.push({ id: e.id, kind: e.kind, key: e.curKey || e.nextKey || '' });
      }
      const blockedCells = [];
      if (change.isoNode) blockedCells.push(change.isoNode);
      if (change.blockCells) for (const k of change.blockCells) blockedCells.push(k);
      for (const b of blockedEnemies) if (b.key) blockedCells.push(b.key);
      for (const ent of s.entrances) if (blockedEntrances.includes(ent.id)) blockedCells.push(ent.key);
      return {
        ok: blockedEntrances.length === 0 && blockedEnemies.length === 0,
        routes: res.routes, blockedEntrances: blockedEntrances, blockedEnemies: blockedEnemies,
        blockedCells: blockedCells, changes: changes, anyChanged: anyChanged, blocked: blocked, oldSet: oldSet
      };
    }

    describeBlockedEval(evalRes) {
      const s = this.state;
      const parts = [];
      if (evalRes.blockedEntrances.length) {
        parts.push('入口 ' + evalRes.blockedEntrances.map((id) => id + '「' + (s.mapDef.entrances[id] || '') + '」').join('、') + ' 将无路可走');
      }
      if (evalRes.blockedEnemies.length) {
        parts.push('场上 ' + evalRes.blockedEnemies.length + ' 个地面敌人将被封死（' + evalRes.blockedEnemies[0].key + '）');
      }
      return parts.join('；');
    }

    requestRecompute(reason) {
      this.recomputeRoutes(reason || '地形变化');
    }

    recomputeRoutes(reason) {
      const s = this.state;
      const blocked = this.getBlockedSet(), oldSet = this.getOldSet();
      const oldRoutes = s.routes;
      const res = this.computeAllRoutes(blocked, oldSet);
      const changed = [];
      for (const ent of s.entrances) {
        const next = res.routes[ent.id];
        if (!next) {
          // Should never happen due to validation; keep previous path as emergency
          if (oldRoutes[ent.id]) res.routes[ent.id] = oldRoutes[ent.id];
          continue;
        }
        const prev = oldRoutes[ent.id];
        if (!prev || prev.path.join('>') !== next.path.join('>') || prev.exitId !== next.exitId) {
          changed.push({
            entrance: ent.id, prevExit: prev ? prev.exitId : null, exitId: next.exitId,
            prevPath: prev ? prev.path.slice() : null, path: next.path.slice(),
            routeChanged: !prev || prev.exitId !== next.exitId || prev.path.join('>') !== next.path.join('>')
          });
        }
      }
      s.routes = res.routes;
      s.routeVersion++;
      if (changed.length) {
        s.stats.reroutes += changed.length;
        this.emit('routeChange', { changed: changed, reason: reason });
        const txt = changed.map((c) => {
          const exitName = s.mapDef.exits[c.exitId] || c.exitId;
          return c.entrance + ' → ' + exitName;
        }).join('，');
        this.log('路由重新收敛（' + reason + '）：' + txt, 'route');
      }
      // Let all terrain-bound enemies recompute from where they are
      for (const e of s.enemies.values()) {
        if (e.dead || e.flying || e.mode !== 'route') continue;
        if (e.blockedBy) { e.pendingReroute = true; continue; }
        this.rerouteEnemy(e, blocked, oldSet);
      }
      return changed;
    }

    rerouteEnemy(e, blocked, oldSet) {
      if (e.dead || e.flying || e.mode !== 'route') return;
      const s = this.state;
      const from = e.curKey;
      const target = e.nextKey;
      const pFrom = from ? this.findPath(from, blocked, oldSet) : null;
      const moving = !!target && target !== from;
      const pNext = (moving && !blocked.has(target)) ? this.findPath(target, blocked, oldSet) : null;
      e.exitId = null;
      if (!moving) {
        if (pFrom && pFrom.path.length > 1) {
          e.nextKey = pFrom.path[1]; e.tail = pFrom.path.slice(2); e.exitId = pFrom.exitId;
        } else if (!pFrom) {
          // trapped — ignore; validation should avoid
        }
        return;
      }
      if (pFrom && pFrom.path.length > 1 && pFrom.path[1] !== target) {
        // New route goes back: reverse smoothly to current cell center
        e.nextKey = from;
        e.tail = pFrom.path.slice(1);
        e.exitId = pFrom.exitId;
        e.reversing = true;
        return;
      }
      if (pNext) {
        e.tail = pNext.path.slice(1);
        e.exitId = pNext.exitId;
        e.reversing = false;
        return;
      }
      if (pFrom && pFrom.path.length > 1) {
        e.nextKey = from;
        e.tail = pFrom.path.slice(1);
        e.exitId = pFrom.exitId;
        e.reversing = true;
        return;
      }
      if (pFrom && pFrom.path.length === 1) {
        e.nextKey = null; e.tail = []; e.exitId = pFrom.exitId;
      }
    }

    /* ------------------------------------------------------------------ */
    /* 塔的查询与放置                                                      */
    /* ------------------------------------------------------------------ */
    cellAt(key) { return this.state.cells.get(key) || null; }
    towerAt(key) { for (const t of this.state.towers.values()) if (t.alive && t.key === key) return t; return null; }
    isolatorAt(key) { for (const iso of this.state.isolators.values()) if (iso.alive && iso.key === key) return iso; return null; }

    getNodeDevice(key) {
      const t = this.towerAt(key);
      if (t && t.cellType === 'node') return { kind: 'tower', tower: t, key: key };
      const iso = this.isolatorAt(key);
      if (iso) return { kind: 'isolator', isolator: iso, key: key };
      return null;
    }

    playerIsolationSource(key) {
      const t = this.towerAt(key);
      if (t && t.cellType === 'node' && GROUND_BLOCK_TYPES[t.type]) return { kind: 'tower', tower: t };
      const iso = this.isolatorAt(key);
      if (iso) return { kind: 'isolator', isolator: iso };
      return null;
    }

    isNodePlayerIsolated(key) { return !!this.playerIsolationSource(key); }
    isNodeBossBlocked(key) {
      for (const b of this.state.bossBlocks.values()) if (b.cells.includes(key)) return true;
      return false;
    }
    isNodeBlocked(key) { return this.isNodePlayerIsolated(key) || this.isNodeBossBlocked(key); }

    getNodeCooldown(key) {
      const until = this.state.nodeCooldown[key] || 0;
      return Math.max(0, until - this.state.simTime);
    }

    isNodeOnCooldown(key) { return this.getNodeCooldown(key) > 0.001; }

    markNodeReleased(key) {
      const s = this.state;
      s.nodeCooldown[key] = s.simTime + C.NODE_COOLDOWN;
      const c = s.cells.get(key);
      const name = c && c.nodeName ? c.nodeName : '交换节点';
      this.log(name + ' 恢复直通，进入 ' + C.NODE_COOLDOWN + ' 秒再隔离冷却。', 'warn');
      this.emit('nodeCooldown', { key: key, until: s.nodeCooldown[key] });
    }

    isTowerEncrypted(t) { return t && t.alive && t.encryptedUntil > this.state.simTime; }

    getTowerStats(t) {
      const def = C.TOWER_TYPES[t.type];
      const lv = (t.level || 1) - 1;
      const stats = {
        hp: def.hp ? def.hp[lv] : 100,
        range: def.range ? def.range[lv] : (def.nodeRange || 0),
        atk: def.atk ? def.atk[lv] : 0,
        rate: def.rate ? def.rate[lv] : 1,
        heal: def.heal ? def.heal[lv] : 0,
        lureRadius: def.lureRadius ? def.lureRadius[lv] : 0,
        trapDuration: def.trapDuration ? def.trapDuration[lv] : 0,
        trapCooldown: def.trapCooldown ? def.trapCooldown[lv] : 0,
        cone: def.cone || 0,
        skillRange: def.skillRange ? def.skillRange[lv] : 0,
        shieldRatio: def.skill && def.skill.shield ? def.skill.shield[lv] : 0,
        skillCooldown: def.skill && def.skill.cooldown ? def.skill.cooldown[lv] : (def.trapCooldown ? def.trapCooldown[lv] : 0),
        shieldDur: def.skill ? def.skill.shieldDur || 8 : 0,
        pierce: 0, slow: 0, slowDur: 0, vulnerable: 0, cap: def.cap ? def.cap[lv] : 0
      };
      if (t.branch) {
        const b = def.branches ? def.branches.find((x) => x.id === t.branch) : null;
        if (b) {
          if (b.hp != null) stats.hp = b.hp;
          if (b.range != null) stats.range = b.range;
          if (b.atk != null) stats.atk = b.atk;
          if (b.rate != null) stats.rate = b.rate;
          if (b.lureRadius != null) stats.lureRadius = b.lureRadius;
          if (b.trapDuration != null) stats.trapDuration = b.trapDuration;
          if (b.skillCd != null) stats.trapCooldown = b.skillCd;
          if (b.pierce != null) stats.pierce = b.pierce;
          if (b.slow != null) stats.slow = b.slow;
          if (b.slowDur != null) stats.slowDur = b.slowDur;
          if (b.vulnerable != null) stats.vulnerable = b.vulnerable;
        }
      }
      return stats;
    }

    canPlaceTower(type, key, opts) {
      opts = opts || {};
      const s = this.state;
      const def = C.TOWER_TYPES[type];
      if (!def) return { ok: false, reason: '未知设备' };
      const c = s.cells.get(key);
      if (!c) return { ok: false, reason: '这里没有可部署的地块' };
      const placement = def.placement;
      if (placement === 'lane_node') {
        if (!(c.type === 'lane' || c.type === 'old' || c.type === 'node')) return { ok: false, reason: '防火墙只能部署在链路或交换节点上' };
      } else if (placement === 'lane') {
        if (!(c.type === 'lane' || c.type === 'old')) return { ok: false, reason: '蜜罐只能部署在链路上' };
      } else if (placement === 'node') {
        if (c.type !== 'node') return { ok: false, reason: '网闸只能部署在交换节点上' };
      } else if (placement === 'platform') {
        if (c.type !== 'platform') return { ok: false, reason: def.name + '只能部署在设备平台上' };
      }
      if (this.towerAt(key)) return { ok: false, reason: '该格已有设备' };
      if (this.isolatorAt(key)) return { ok: false, reason: '该节点上已有应急隔离器' };
      if (this.cellOccupiedByEnemy(key)) return { ok: false, reason: '该格正被敌人占用，无法部署' };
      let costC = def.costC, costI = 0;
      if (c.type === 'node') costI = def.nodeIntel || 0;
      if (opts.free) { costC = 0; costI = 0; }
      if (s.resources.compute < costC) return { ok: false, reason: '算力不足（需要 ' + costC + '）', needCompute: costC };
      if (s.resources.intel < costI) return { ok: false, reason: '情报不足（隔离节点需要 ' + costI + ' 情报）', needIntel: costI };
      if (c.type === 'node') {
        const cd = this.getNodeCooldown(key);
        if (cd > 0.001) return { ok: false, reason: (c.nodeName || '节点') + ' 仍在再隔离冷却中（剩余 ' + cd.toFixed(1) + ' 秒）', cooldown: cd };
        const evalRes = this.evaluateChange({ isoNode: key });
        if (!evalRes.ok) {
          return { ok: false, reason: '隔离将被拒绝：' + this.describeBlockedEval(evalRes), evalRes: evalRes };
        }
        return { ok: true, costC: costC, costI: costI, evalRes: evalRes };
      }
      return { ok: true, costC: costC, costI: costI };
    }

    cellOccupiedByEnemy(key) {
      const s = this.state, c = s.cells.get(key);
      if (!c) return false;
      for (const e of s.enemies.values()) {
        if (e.dead || e.flying) continue;
        if (e.curKey === key && dist2(e.x, e.z, c.x, c.z) < 0.16) return true;
        if (dist2(e.x, e.z, c.x, c.z) < 0.18) return true;
      }
      return false;
    }

    deployTower(type, key, opts) {
      opts = opts || {};
      const s = this.state, def = C.TOWER_TYPES[type];
      const chk = this.canPlaceTower(type, key, opts);
      if (!chk.ok) return { ok: false, reason: chk.reason, ...chk };
      const c = s.cells.get(key);
      if (!opts.free) {
        s.resources.compute -= chk.costC;
        if (chk.costI) s.resources.intel -= chk.costI;
      }
      const stats = this.getTowerStats({ type: type, level: 1, branch: null });
      const t = {
        id: 't' + (s.nextId++), type: type, key: key, gx: c.x, gz: c.z, cellType: c.type,
        level: 1, branch: null, alive: true, hp: stats.hp, maxHp: stats.hp,
        facing: opts.facing != null ? opts.facing : Math.atan2((s.H - 1) / 2 - c.z, (s.W - 1) / 2 - c.x),
        fireTimer: (opts.initialDelay != null ? opts.initialDelay : 0.15), skillReadyAt: 0,
        encryptedUntil: 0, shield: 0, shieldUntil: 0, blockedIds: new Set(), luredIds: new Set(),
        spentC: chk.costC + (opts.spentExtraC || 0), spentI: chk.costI + (opts.spentExtraI || 0),
        created: s.simTime, kills: 0, damageDealt: 0, healDone: 0, repairFxAt: 0,
        recoilUntil: 0, aimAngle: 0, lastAttackerId: null, pendingReroute: false, isPreview: false
      };
      s.towers.set(t.id, t);
      s.stats.towersBuilt++;
      this.emit('towerDeploy', { towerId: t.id, kind: type, key: key, gx: c.x, gz: c.z, level: 1, cellType: c.type });
      const cellName = c.nodeName || (c.type === 'node' ? '交换节点' : (c.type === 'platform' ? '设备平台' : '链路'));
      if (c.type === 'node') {
        this.log('已在 ' + cellName + ' 部署' + def.name + '，节点隔离生效。', 'good');
        this.recomputeRoutes('节点隔离');
        this.emit('nodeIsolated', { key: key, by: type, towerId: t.id });
      } else {
        this.log('已部署' + def.name + '（' + cellName + '）。', 'good');
      }
      return { ok: true, tower: t, costC: chk.costC, costI: chk.costI };
    }

    addTowerDirect(type, key, opts) {
      opts = opts || {};
      const res = this.deployTower(type, key, Object.assign({ free: true, initialDelay: 0.3 }, opts));
      if (!res.ok) return res;
      const t = res.tower;
      if (opts.level === 2) {
        t.level = 2;
        if (opts.branch) t.branch = opts.branch;
        const st = this.getTowerStats(t);
        const ratio = opts.hpRatio != null ? opts.hpRatio : 1;
        t.maxHp = st.hp; t.hp = Math.max(1, Math.round(st.hp * ratio));
      } else if (opts.hpRatio != null) {
        t.hp = Math.max(1, Math.round(t.maxHp * opts.hpRatio));
      }
      if (opts.encryptedFor != null) t.encryptedUntil = this.state.simTime + opts.encryptedFor;
      if (opts.shieldRatio) { t.shield = Math.round(t.maxHp * opts.shieldRatio); t.shieldUntil = this.state.simTime + (opts.shieldDur || 8); }
      return res;
    }

    upgradeTower(towerId, branchId) {
      const s = this.state, t = s.towers.get(towerId);
      if (!t || !t.alive) return { ok: false, reason: '设备不存在' };
      if (t.level >= 2) return { ok: false, reason: '已达到最高等级' };
      const def = C.TOWER_TYPES[t.type];
      const needC = def.upgradeC || 0, needI = def.branchIntel || 0;
      if (def.branches) {
        if (!branchId) return { ok: false, reason: '需要选择一个升级分支', needBranch: true };
        if (!def.branches.some((b) => b.id === branchId)) return { ok: false, reason: '无效的分支' };
      }
      if (s.resources.compute < needC) return { ok: false, reason: '算力不足（需要 ' + needC + '）' };
      if (s.resources.intel < needI) return { ok: false, reason: '情报不足（选择分支需要 ' + needI + ' 情报）' };
      const oldStats = this.getTowerStats(t);
      s.resources.compute -= needC; s.resources.intel -= needI;
      t.level = 2; t.branch = branchId || null; t.spentC += needC; t.spentI += needI;
      const newStats = this.getTowerStats(t);
      t.maxHp = newStats.hp;
      t.hp = Math.min(t.maxHp, t.hp + Math.max(0, newStats.hp - oldStats.hp));
      s.stats.upgrades++;
      const b = branchId && def.branches ? def.branches.find((x) => x.id === branchId) : null;
      this.emit('towerUpgrade', { towerId: t.id, key: t.key, kind: t.type, level: 2, branch: t.branch, gx: t.gx, gz: t.gz });
      this.log(def.name + ' 已升级至 2 级' + (b ? '（选择分支：' + b.name + '）' : '') + '。', 'good');
      return { ok: true, tower: t, costC: needC, costI: needI, branch: b };
    }

    sellTower(towerId) {
      const s = this.state, t = s.towers.get(towerId);
      if (!t || !t.alive) return { ok: false, reason: '设备不存在' };
      const refund = Math.floor(t.spentC * 0.6);
      this.removeTowerInternal(t, 'sold');
      s.stats.towersSold++;
      s.resources.compute += refund;
      this.emit('towerSell', { towerId: towerId, key: t.key, kind: t.type, refund: refund, gx: t.gx, gz: t.gz });
      this.log('已撤下' + C.TOWER_TYPES[t.type].name + '，返还 ' + refund + ' 算力。', 'info');
      return { ok: true, refund: refund };
    }

    removeTowerInternal(t, reason, opts) {
      opts = opts || {};
      const s = this.state;
      if (!t || !t.alive) return;
      t.alive = false;
      const wasNode = t.cellType === 'node' && GROUND_BLOCK_TYPES[t.type];
      // release blocked enemies
      for (const id of Array.from(t.blockedIds)) {
        const e = s.enemies.get(id);
        if (e) {
          e.blockedBy = null;
          if (e.mode === 'route' && !e.dead) {
            e.pendingReroute = true;
            this.releaseEnemyImmediate(e);
          }
        }
      }
      t.blockedIds.clear();
      // release lured enemies
      for (const e of s.enemies.values()) {
        if (e.luredBy === t.id) {
          this.returnEnemyToRoute(e);
        }
      }
      s.towers.delete(t.id);
      this.emit('towerRemove', { towerId: t.id, key: t.key, kind: t.type, gx: t.gx, gz: t.gz, reason: reason || 'sold', destroyed: reason === 'destroyed' });
      if (reason === 'destroyed') {
        s.stats.towersLost++;
        this.emit('towerDestroy', { towerId: t.id, key: t.key, kind: t.type, gx: t.gx, gz: t.gz });
        this.log(C.TOWER_TYPES[t.type].name + ' 被摧毁！', 'danger');
      }
      if (wasNode) {
        this.releaseAssaultsForNode(t.key);
        this.markNodeReleased(t.key);
        this.recomputeRoutes('节点旁路直通');
      }
    }

    releaseEnemyImmediate(e) {
      // used when its blocker disappears: continue along current edge, applying reroute
      if (!e || e.dead) return;
      if (e.mode === 'route') {
        const blocked = this.getBlockedSet(), oldSet = this.getOldSet();
        this.rerouteEnemy(e, blocked, oldSet);
      }
    }

    damageTower(t, amount, source, opts) {
      opts = opts || {};
      const s = this.state;
      if (!t || !t.alive) return;
      amount = Math.max(0, amount);
      let remaining = amount;
      if (t.shield > 0 && t.shieldUntil > s.simTime) {
        const absorbed = Math.min(t.shield, remaining);
        t.shield -= absorbed; remaining -= absorbed; s.stats.shieldAbsorbed += absorbed;
        this.emit('towerHit', { towerId: t.id, key: t.key, amount: absorbed, shield: true, gx: t.gx, gz: t.gz, sourceId: source ? source.id : null });
        if (t.shield <= 0.01) { t.shield = 0; t.shieldUntil = 0; this.emit('towerShieldBreak', { towerId: t.id, key: t.key, gx: t.gx, gz: t.gz }); }
      }
      if (remaining > 0.001) {
        t.hp -= remaining; s.stats.damageTaken += remaining;
        t.lastAttackerId = source ? source.id : null;
        t.lastHitAt = s.simTime;
        this.emit('towerHit', { towerId: t.id, key: t.key, amount: remaining, shield: false, gx: t.gx, gz: t.gz, sourceId: source ? source.id : null, sourceKind: source ? source.kind : null });
        if (opts.encrypt) this.applyEncrypt(t, opts.encrypt);
        if (t.hp <= 0) {
          t.hp = 0;
          this.removeTowerInternal(t, 'destroyed');
        }
      } else if (opts.encrypt) {
        this.applyEncrypt(t, opts.encrypt);
      }
    }

    applyEncrypt(t, duration) {
      const s = this.state;
      if (!t || !t.alive) return;
      const def = C.TOWER_TYPES[t.type];
      if (t.type === 'honeypot') return; // 蜜罐不会被加密
      if (this.isTowerEncrypted(t)) return; // 已加密时不再刷新，避免单个勒索者永久锁死
      t.encryptedUntil = s.simTime + duration;
      this.emit('towerEncrypted', { towerId: t.id, key: t.key, until: t.encryptedUntil, gx: t.gx, gz: t.gz });
    }

    clearEncrypt(t) {
      if (!t) return;
      const was = t.encryptedUntil > this.state.simTime;
      t.encryptedUntil = 0;
      if (was) this.emit('towerDecrypted', { towerId: t.id, key: t.key, gx: t.gx, gz: t.gz });
    }

    /* ------------------------------------------------------------------ */
    /* 塔的技能                                                            */
    /* ------------------------------------------------------------------ */
    getTowerSkillInfo(t) {
      const def = C.TOWER_TYPES[t.type];
      if (!def.skill) return null;
      const st = this.getTowerStats(t);
      return {
        name: def.skill.name, desc: def.skill.desc, icon: def.skill.icon,
        cooldown: st.skillCooldown, readyAt: t.skillReadyAt,
        remaining: Math.max(0, t.skillReadyAt - this.state.simTime),
        encrypted: this.isTowerEncrypted(t)
      };
    }

    useTowerSkill(towerId) {
      const s = this.state, t = s.towers.get(towerId);
      if (!t || !t.alive) return { ok: false, reason: '设备不存在' };
      const def = C.TOWER_TYPES[t.type];
      if (!def.skill) return { ok: false, reason: '该设备没有主动技能' };
      if (this.isTowerEncrypted(t)) return { ok: false, reason: '设备处于加密状态，无法释放技能' };
      const remain = t.skillReadyAt - s.simTime;
      if (remain > 0.001) return { ok: false, reason: '技能冷却中（剩余 ' + remain.toFixed(1) + ' 秒）' };
      const stats = this.getTowerStats(t);
      if (t.type === 'honeypot') {
        let targets = [];
        for (const e of s.enemies.values()) {
          if (e.dead || e.flying) continue;
          if (e.luredBy === t.id && e.mode === 'lured') {
            if (dist2(e.x, e.z, t.gx, t.gz) <= (stats.lureRadius + 0.9) * (stats.lureRadius + 0.9)) targets.push(e);
          }
        }
        if (!targets.length) return { ok: false, reason: '诱捕范围内没有被诱来的敌人' };
        const dur = stats.trapDuration || 3.6;
        for (const e of targets) {
          e.trapUntil = Math.max(e.trapUntil || 0, s.simTime + dur);
          e.trappedBy = t.id;
        }
        t.skillReadyAt = s.simTime + (stats.skillCooldown || 14);
        s.stats.skillsUsed++;
        this.emit('skill', { towerId: t.id, kind: 'honeypot', skill: 'trap', gx: t.gx, gz: t.gz, targets: targets.map((e) => e.id), radius: stats.lureRadius, duration: dur });
        this.log('蜜罐释放「诱捕」，困住 ' + targets.length + ' 个被诱来的敌人。', 'good');
        return { ok: true, targets: targets.length, duration: dur };
      }
      if (t.type === 'repair') {
        const shieldRatio = stats.shieldRatio || 0.45, dur = stats.shieldDur || 8;
        const range = stats.skillRange || 3.8;
        let targets = [];
        for (const ally of s.towers.values()) {
          if (!ally.alive || ally.id === t.id) continue;
          if (dist2(ally.gx, ally.gz, t.gx, t.gz) <= range * range) targets.push(ally);
        }
        if (!targets.length) return { ok: false, reason: '范围内没有可支援的友方塔' };
        for (const ally of targets) {
          const amt = Math.round(ally.maxHp * shieldRatio);
          ally.shield = Math.max(ally.shield || 0, amt);
          ally.shieldUntil = Math.max(ally.shieldUntil || 0, s.simTime + dur);
          const wasEnc = ally.encryptedUntil > s.simTime;
          ally.encryptedUntil = 0;
          this.emit('towerShield', { towerId: ally.id, key: ally.key, gx: ally.gx, gz: ally.gz, amount: ally.shield, sourceId: t.id, until: ally.shieldUntil, decrypted: wasEnc });
        }
        t.skillReadyAt = s.simTime + (stats.skillCooldown || 18);
        s.stats.skillsUsed++;
        this.emit('skill', { towerId: t.id, kind: 'repair', skill: 'redundancy', gx: t.gx, gz: t.gz, targets: targets.map((a) => a.id), radius: range, duration: dur });
        this.log('修复进程释放「冗余切换」，为 ' + targets.length + ' 座友塔提供护盾并解除加密。', 'good');
        return { ok: true, targets: targets.length, shieldRatio: shieldRatio, duration: dur };
      }
      return { ok: false, reason: '该设备没有主动技能' };
    }

    /* ------------------------------------------------------------------ */
    /* 道具                                                                */
    /* ------------------------------------------------------------------ */
    getItemCooldown(itemId) { return Math.max(0, (this.state.itemReadyAt[itemId] || 0) - this.state.simTime); }

    getDowngradeCells(centerKey, radius) {
      const s = this.state, center = s.cells.get(centerKey);
      if (!center) return [];
      const r = radius != null ? radius : C.ITEM_TYPES.protocol_downgrade.radius;
      const cells = [];
      s.cells.forEach((c, k) => {
        if (c.type !== 'lane' && c.type !== 'old' && c.type !== 'entrance' && c.type !== 'exit') return;
        if (dist2(c.x, c.z, center.x, center.z) <= r * r + 1e-6) cells.push(k);
      });
      return cells;
    }

    previewItem(itemId, target) {
      const s = this.state, def = C.ITEM_TYPES[itemId];
      if (!def) return { ok: false, reason: '未知道具' };
      if (target == null) return { ok: false, reason: '请选择目标位置' };
      const cd = this.getItemCooldown(itemId);
      if (cd > 0.001) return { ok: false, reason: def.name + ' 冷却中（剩余 ' + cd.toFixed(1) + ' 秒）' };
      const res = def.resource === 'intel' ? s.resources.intel : s.resources.compute;
      if (res < def.cost) return { ok: false, reason: (def.resource === 'intel' ? '情报' : '算力') + '不足（需要 ' + def.cost + '）' };
      if (itemId === 'emergency_isolator') {
        const c = s.cells.get(target);
        if (!c || c.type !== 'node') return { ok: false, reason: '应急隔离器只能投放于交换节点' };
        if (this.towerAt(target)) return { ok: false, reason: '该节点已经部署了设备' };
        if (this.isolatorAt(target)) return { ok: false, reason: '该节点已有应急隔离器' };
        if (this.cellOccupiedByEnemy(target)) return { ok: false, reason: '该节点正被敌人占用' };
        if (this.getNodeCooldown(target) > 0.001) return { ok: false, reason: (c.nodeName || '节点') + ' 仍在再隔离冷却中（剩余 ' + this.getNodeCooldown(target).toFixed(1) + ' 秒）' };
        const ev = this.evaluateChange({ isoNode: target });
        if (!ev.ok) return { ok: false, reason: '隔离将被拒绝：' + this.describeBlockedEval(ev), evalRes: ev };
        return { ok: true, itemId: itemId, target: target, evalRes: ev, cost: def.cost, resource: def.resource };
      }
      if (itemId === 'protocol_downgrade') {
        const c = s.cells.get(target);
        if (!c || !(c.type === 'lane' || c.type === 'old' || c.type === 'entrance' || c.type === 'exit')) return { ok: false, reason: '协议降级需要投放于链路区域' };
        const cells = this.getDowngradeCells(target, def.radius);
        if (!cells.length) return { ok: false, reason: '该位置附近没有可影响的链路' };
        const ev = this.evaluateChange({ oldCells: cells });
        if (!ev.ok) return { ok: false, reason: '投放将被拒绝：' + this.describeBlockedEval(ev), evalRes: ev };
        return { ok: true, itemId: itemId, target: target, cells: cells, evalRes: ev, cost: def.cost, resource: def.resource, center: { x: c.x, z: c.z }, radius: def.radius };
      }
      if (itemId === 'backup_restore') {
        const t = s.towers.get(target) || this.towerAt(target);
        if (!t || !t.alive) return { ok: false, reason: '需要选择一座存活的塔' };
        const enc = t.encryptedUntil > s.simTime;
        if (t.hp >= t.maxHp - 0.5 && !enc) return { ok: false, reason: '目标状态完好，无需还原' };
        return { ok: true, itemId: itemId, target: t.id, tower: t, cost: def.cost, resource: def.resource, heal: Math.min(t.maxHp - t.hp, t.maxHp * def.healRatio), decrypt: enc };
      }
      return { ok: false, reason: '未知道具' };
    }

    applyItem(itemId, target) {
      const s = this.state, def = C.ITEM_TYPES[itemId];
      const pv = this.previewItem(itemId, target);
      if (!pv.ok) return pv;
      if (def.resource === 'intel') s.resources.intel -= def.cost; else s.resources.compute -= def.cost;
      s.itemReadyAt[itemId] = s.simTime + def.cooldown;
      s.stats.itemsUsed++;
      this.emit('itemUse', { itemId: itemId, target: target, cost: def.cost, resource: def.resource, gx: pv.center ? pv.center.x : null, gz: pv.center ? pv.center.z : null });
      if (itemId === 'emergency_isolator') {
        const c = s.cells.get(target);
        const iso = {
          id: 'iso' + (s.nextId++), key: target, gx: c.x, gz: c.z, alive: true,
          hp: def.hp, maxHp: def.hp, expiresAt: s.simTime + def.duration, created: s.simTime
        };
        s.isolators.set(iso.id, iso);
        this.recomputeRoutes('应急隔离');
        this.emit('nodeIsolated', { key: target, by: 'isolator', isolatorId: iso.id, gx: c.x, gz: c.z, until: iso.expiresAt });
        this.emit('itemApplied', { itemId: itemId, target: target, cells: [target], radius: 1, gx: c.x, gz: c.z });
        this.log('应急隔离器已在 ' + (c.nodeName || '交换节点') + ' 生效，持续 ' + def.duration + ' 秒。', 'warn');
        return { ok: true, itemId: itemId, isolator: iso, evalRes: pv.evalRes };
      }
      if (itemId === 'protocol_downgrade') {
        const center = pv.center;
        const d = {
          id: 'dg' + (s.nextId++), key: target, gx: center.x, gz: center.z, radius: pv.radius, cells: pv.cells.slice(),
          expiresAt: s.simTime + def.duration, created: s.simTime, alive: true
        };
        s.downgrades.set(d.id, d);
        this.recomputeRoutes('协议降级');
        this.emit('itemApplied', { itemId: itemId, target: target, cells: d.cells.slice(), radius: d.radius, gx: center.x, gz: center.z, until: d.expiresAt });
        this.log('协议降级已投放：' + d.cells.length + ' 格链路暂时改用旧协议。', 'warn');
        return { ok: true, itemId: itemId, downgrade: d, evalRes: pv.evalRes };
      }
      if (itemId === 'backup_restore') {
        const t = pv.tower;
        const before = t.hp;
        t.hp = Math.min(t.maxHp, t.hp + t.maxHp * def.healRatio);
        const healed = t.hp - before;
        const dec = t.encryptedUntil > s.simTime;
        if (dec) this.clearEncrypt(t);
        s.stats.towersRepaired++;
        this.emit('itemApplied', { itemId: itemId, target: t.id, towerKey: t.key, gx: t.gx, gz: t.gz, healed: healed, decrypted: dec });
        this.log('备份还原：' + C.TOWER_TYPES[t.type].name + ' 恢复 ' + Math.round(healed) + ' 生命' + (dec ? '并解除加密' : '') + '。', 'good');
        return { ok: true, itemId: itemId, tower: t, healed: healed, decrypted: dec };
      }
      return pv;
    }

    /* ------------------------------------------------------------------ */
    /* 敌人生成                                                            */
    /* ------------------------------------------------------------------ */
    hpScaleForWave() {
      const s = this.state;
      return 1 + 0.064 * s.waveIndex + s.mapIndex * 0.05;
    }

    spawnEnemy(type, entryId, opts) {
      opts = opts || {};
      const s = this.state;
      const def = C.ENEMY_TYPES[type];
      if (!def) return null;
      const blocked = this.getBlockedSet(), oldSet = this.getOldSet();
      let entrance = s.entrances.find((c) => c.id === (opts.entry || entryId)) || s.entranceByKey[entryId] || s.entranceByKey[opts.startKey];
      let startCell = opts.startKey ? s.cells.get(opts.startKey) : entrance;
      if (!startCell) return null;
      const isFlying = !!def.flying;
      let path = null, exitCell = null, exitId = null;
      if (!isFlying) {
        path = this.findPath(startCell.key, blocked, oldSet);
        if (!path) return null;
        exitCell = s.cells.get(path.exitKey); exitId = path.exitId;
      } else {
        // choose nearest exit from this start cell (or opts.exitId)
        let best = null, bd = Infinity;
        for (const ex of s.exits) {
          const d = dist2(startCell.x, startCell.z, ex.x, ex.z);
          if (opts.exitId && ex.id === opts.exitId) { best = ex; bd = -1; break; }
          if (d < bd) { bd = d; best = ex; }
        }
        exitCell = best; exitId = best.id;
      }
      const boss = !!def.boss;
      const hpMul = opts.hpMul != null ? opts.hpMul : (boss ? 1 : this.hpScaleForWave());
      let hp = Math.round(def.hp * hpMul);
      if (boss) hp = Math.round(def.hp * (opts.hpMul != null ? opts.hpMul : (1 + s.mapIndex * 0.02)));
      if (opts.hpOverride != null) hp = opts.hpOverride;
      const id = 'e' + (s.nextId++);
      const rng = s.rng;
      // lateral jitter for readability without affecting topology
      const jitter = ((hashKey(id) % 100) / 100 - 0.5) * 0.26;
      let sx = startCell.x, sz = startCell.z;
      if (path && path.path.length > 1) {
        const n = s.cells.get(path.path[1]);
        const dx = n.x - startCell.x, dz = n.z - startCell.z;
        sx += -dz * jitter; sz += dx * jitter;
      } else if (isFlying) {
        sx += jitter * 0.5;
      }
      const e = {
        id: id, kind: type, def: def, boss: boss, flying: isFlying, entry: (entrance ? entrance.id : (opts.entry || '?')),
        exitId: exitId,
        hp: hp, maxHp: hp, shield: 0, shieldMax: 0, shieldOwnerId: null,
        x: sx, z: sz, y: isFlying ? (opts.y || 2.75) : 0,
        fx: sx, fz: sz, // visual jitter anchor to cell center (used for returning)
        blockCost: def.block || 0,
        curKey: startCell.key, nextKey: null, tail: [], exitKey: exitCell.key,
        mode: isFlying ? 'flying' : 'route',
        blockedBy: null, luredBy: null, lureX: 0, lureZ: 0, assault: null, returnTarget: null,
        trapUntil: 0, trappedBy: null, slowUntil: 0, slowFactor: 0,
        revealed: !!opts.revealed, detectedUntil: 0, permanentReveal: false, hasCloned: false, canClone: def.id === 'worm' && !opts.isClone && opts.canClone !== false,
        isClone: !!opts.isClone, pendingReroute: false, dead: false, spawnedAt: s.simTime, lastHitAt: -10,
        dirX: 0, dirZ: 1, stateTimer: 0, attackTimer: (opts.attackTimer != null ? opts.attackTimer : 0.25), rangedTimer: 0.4 + (hashKey(id) % 5) * 0.05,
        luredAt: 0, lastLureEmit: -10, flankSeed: hashKey(id) % 1000,
        bossPhase: opts.bossPhase || 0, nextAbilityAt: opts.nextAbilityAt != null ? opts.nextAbilityAt : 6.5,
        nextStormAt: opts.nextStormAt != null ? opts.nextStormAt : 16, nextSummonAt: opts.nextSummonAt != null ? opts.nextSummonAt : 14,
        armor: 0, telegraphId: null, abilityCount: 0, telegraphCooldown: 0, phaseShown: opts.bossPhase || 0,
        speedMul: opts.speedMul || 1
      };
      if (def.id === 'worm') e.canClone = !opts.isClone && opts.canClone !== false;
      if (opts.bossPhase) { e.bossPhase = opts.bossPhase; if (def.id === 'boss_zheying' && opts.bossPhase >= 1) { e.armor = 0.35; e.permanentReveal = true; } }
      if (opts.revealed) { e.revealed = true; e.permanentReveal = true; }
      if (opts.shield != null) { e.shield = opts.shield; e.shieldMax = opts.shield; }
      if (opts.slowUntil) { e.slowUntil = opts.slowUntil; e.slowFactor = opts.slowFactor || 0.38; }
      if (isFlying) {
        e.exitKey = exitCell.key; e.exitId = exitCell.id;
        const dx = exitCell.x - sx, dz = exitCell.z - sz; const d = Math.hypot(dx, dz) || 1; e.dirX = dx / d; e.dirZ = dz / d;
        e.flightDist = d; e.flightT = 0;
      } else if (path) {
        if (path.path.length > 1) {
          e.nextKey = path.path[1]; e.tail = path.path.slice(2);
          const n = s.cells.get(e.nextKey); const dx = n.x - e.x, dz = n.z - e.z; const d = Math.hypot(dx, dz) || 1; e.dirX = dx / d; e.dirZ = dz / d;
        } else {
          e.nextKey = null; e.tail = [];
        }
        if (opts.assault) { e.mode = 'assault'; e.assault = opts.assault; }
        if (opts.placeAt) this._placeEnemyAtCell(e, opts.placeAt, blocked, oldSet, opts);
      }
      s.enemies.set(e.id, e);
      s.stats.killsByType[type] = s.stats.killsByType[type] || 0;
      this.emit('enemySpawn', { enemyId: e.id, kind: type, entry: e.entry, boss: boss, gx: e.x, gz: e.z, flying: isFlying, phase: e.bossPhase });
      return e;
    }

    _placeEnemyAtCell(e, key, blocked, oldSet, opts) {
      const s = this.state;
      let p = opts.reversePath ? null : this.findPath(key, blocked, oldSet);
      if (!p) return false;
      const cell = s.cells.get(key);
      e.curKey = key; e.x = cell.x; e.z = cell.z; e.tail = p.path.slice(2);
      if (p.path.length > 1) {
        e.nextKey = p.path[1];
        const n = s.cells.get(e.nextKey); const dx = n.x - e.x, dz = n.z - e.z; const d = Math.hypot(dx, dz) || 1; e.dirX = dx / d; e.dirZ = dz / d;
      } else {
        e.nextKey = null; e.tail = [];
      }
      e.exitId = p.exitId; e.exitKey = p.exitKey;
      // optional partial progress along first edge
      if (opts.edgeT && e.nextKey) {
        const n = s.cells.get(e.nextKey);
        e.x = cell.x + (n.x - cell.x) * opts.edgeT;
        e.z = cell.z + (n.z - cell.z) * opts.edgeT;
      }
      return true;
    }

    spawnCloneFromNode(e, nodeKey) {
      const s = this.state;
      if (e.hasCloned || !e.canClone || e.kind !== 'worm' || e.dead) return;
      e.hasCloned = true;
      s.stats.clones++;
      const clone = this.spawnEnemy('worm', e.entry, {
        startKey: nodeKey, isClone: true, canClone: false, exitId: e.exitId,
        hpMul: this.hpScaleForWave() * 0.68
      });
      if (clone) {
        // slight lateral offset to distinguish
        clone.x += 0.16; clone.z -= 0.12;
        this.emit('clone', { enemyId: e.id, cloneId: clone.id, key: nodeKey, gx: clone.x, gz: clone.z });
      }
    }

    /* ------------------------------------------------------------------ */
    /* 敌人受伤与击杀                                                      */
    /* ------------------------------------------------------------------ */
    isTargetableSingle(e, now) {
      if (!e || e.dead) return false;
      const t = now != null ? now : this.state.simTime;
      if (e.kind === 'trojan' && !e.revealed) return false;
      if (e.kind === 'boss_zheying' && e.bossPhase === 0 && !e.permanentReveal && !(e.detectedUntil > t)) return false;
      return true;
    }

    isEnemyHidden(e) {
      if (!e || e.dead) return false;
      if (e.kind === 'trojan' && !e.revealed) return true;
      if (e.kind === 'boss_zheying' && e.bossPhase === 0 && !e.permanentReveal && !(e.detectedUntil > this.state.simTime)) return true;
      return false;
    }

    revealEnemy(e, how) {
      if (!e || e.dead) return;
      const s = this.state, now = s.simTime;
      if (e.kind === 'trojan' && !e.revealed) {
        e.revealed = true; e.permanentReveal = true;
        this.emit('reveal', { enemyId: e.id, kind: e.kind, how: how || 'detect', gx: e.x, gz: e.z });
        if (e.entry) this.statsQuietReveal = (this.statsQuietReveal || 0) + 1;
      } else if (e.kind === 'boss_zheying' && e.bossPhase === 0) {
        if (!(e.detectedUntil > now + 0.05)) {
          this.emit('reveal', { enemyId: e.id, kind: e.kind, how: how || 'detect', gx: e.x, gz: e.z });
        }
        e.detectedUntil = Math.max(e.detectedUntil, now + 0.5);
      }
    }

    damageEnemy(e, amount, opts) {
      opts = opts || {};
      const s = this.state;
      if (!e || e.dead || amount <= 0) return 0;
      let dmg = amount;
      if (e.kind === 'trojan' && !e.revealed) dmg = amount;
      if (e.kind === 'boss_zheying' && e.bossPhase >= 1) dmg *= (1 - (e.armor || 0.35));
      if (e.trappedBy && e.trapUntil > s.simTime) {
        const ht = s.towers.get(e.trappedBy);
        if (ht && ht.alive) {
          const st = this.getTowerStats(ht);
          if (st.vulnerable) dmg *= (1 + st.vulnerable);
        }
      }
      let remaining = dmg;
      let absorbed = 0;
      if (e.shield > 0) {
        absorbed = Math.min(e.shield, remaining);
        e.shield -= absorbed; remaining -= absorbed;
        if (e.shield <= 0.01) {
          e.shield = 0;
          const ownerId = e.shieldOwnerId; e.shieldOwnerId = null;
          // make sure packers can re-grant if still in range
          if (ownerId) { const p = s.enemies.get(ownerId); if (p && p.shieldedSet) p.shieldedSet.delete(e.id); }
          this.emit('enemyShieldBreak', { enemyId: e.id, gx: e.x, gz: e.z });
        } else {
          this.emit('enemyShieldHit', { enemyId: e.id, gx: e.x, gz: e.z, amount: absorbed });
        }
      }
      if (remaining > 0) {
        e.hp -= remaining; e.lastHitAt = s.simTime; s.stats.damageDealt += remaining;
        if (opts.tower) opts.tower.damageDealt += remaining;
      }
      this.emit('enemyHit', { enemyId: e.id, kind: e.kind, gx: e.x, gz: e.z, amount: remaining + absorbed, shield: absorbed > 0, boss: e.boss });
      if (e.hp <= 0) this.killEnemy(e, opts);
      return remaining + absorbed;
    }

    killEnemy(e, opts) {
      opts = opts || {};
      const s = this.state;
      if (!e || e.dead) return;
      e.dead = true; e.hp = 0;
      // release block
      if (e.blockedBy) {
        const t = s.towers.get(e.blockedBy);
        if (t) t.blockedIds.delete(e.id);
        e.blockedBy = null;
      }
      if (e.luredBy) {
        const ht = s.towers.get(e.luredBy);
        if (ht) ht.luredIds.delete(e.id);
        e.luredBy = null;
      }
      // rewards
      const bounty = e.bounty != null ? e.bounty : (e.def.bounty || 0);
      const intel = e.def.intel || 0;
      const gotC = this.addCompute(bounty, 'kill');
      const gotI = intel ? this.addIntel(intel, 'kill') : 0;
      s.stats.killsTotal++; s.stats.killsByType[e.kind] = (s.stats.killsByType[e.kind] || 0) + 1;
      if (opts.tower) opts.tower.kills = (opts.tower.kills || 0) + 1;
      if (e.boss) {
        s.stats.bossKills++;
        this.log('Boss「' + e.def.name + '」已被击溃！', 'good');
      }
      // Trojan payload if killed while disguised
      if (e.kind === 'trojan' && !e.revealed && !opts.allowHiddenPayload && opts.noPayload !== true) {
        s.stats.payloads++;
        this.triggerTrojanPayload(e);
      }
      // if packer, release shields owned by it
      if (e.kind === 'packer') {
        for (const ally of s.enemies.values()) {
          if (ally.shieldOwnerId === e.id) {
            ally.shieldOwnerId = null; ally.shield = 0;
            for (const p of s.enemies.values()) if (p.shieldedSet) p.shieldedSet.delete(ally.id);
            this.emit('enemyShieldBreak', { enemyId: ally.id, gx: ally.x, gz: ally.z, reason: 'packerDead' });
          }
        }
      }
      // remove from shield aura sets of all packers
      for (const p of s.enemies.values()) if (p.shieldedSet) p.shieldedSet.delete(e.id);
      this.emit('enemyDeath', {
        enemyId: e.id, kind: e.kind, gx: e.x, gz: e.z, boss: e.boss, phase: e.bossPhase,
        bounty: gotC, intel: gotI, hidden: e.kind === 'trojan' && !e.revealed, revealed: e.revealed,
        flying: e.flying, leave: e.leaving || false
      });
      if (!e.leaving && !e.boss) {
        // small kill log only for notable enemies
        if (e.kind === 'packer' || e.kind === 'ransomware' || e.kind === 'flood') {
          // keep logs calm
        }
      }
    }

    triggerTrojanPayload(e) {
      const s = this.state;
      const now = s.simTime;
      const radius = 1.75, dmg = 34 + s.waveIndex * 1.2;
      const hit = [];
      for (const t of Array.from(s.towers.values())) {
        if (!t.alive) continue;
        if (dist2(t.gx, t.gz, e.x, e.z) <= radius * radius) {
          hit.push({ towerId: t.id, key: t.key, gx: t.gx, gz: t.gz });
          this.damageTower(t, dmg, e, {});
        }
      }
      this.emit('payload', { enemyId: e.id, gx: e.x, gz: e.z, radius: radius, hit: hit });
      this.log('未显形木马被消灭，释放载荷冲击附近 ' + hit.length + ' 座设备！', 'warn');
    }

    leakEnemy(e) {
      const s = this.state;
      if (!e || e.dead) return;
      e.dead = true; e.leaving = true;
      if (e.blockedBy) { const t = s.towers.get(e.blockedBy); if (t) t.blockedIds.delete(e.id); }
      if (e.luredBy) { const ht = s.towers.get(e.luredBy); if (ht) ht.luredIds.delete(e.id); }
      for (const p of s.enemies.values()) if (p.shieldedSet) p.shieldedSet.delete(e.id);
      const leak = e.def.leak || 1;
      s.integrity = Math.max(0, s.integrity - leak);
      s.stats.leaks++; s.stats.leaksByType[e.kind] = (s.stats.leaksByType[e.kind] || 0) + 1;
      this.emit('enemyLeak', { enemyId: e.id, kind: e.kind, gx: e.x, gz: e.z, damage: leak, boss: e.boss, flying: e.flying });
      this.log((e.boss ? 'Boss「' + e.def.name + '」' : e.def.name) + ' 突破防线进入 ' + (s.mapDef.exits[e.exitId] || '出口') + '，中枢完整度 -' + leak + '。', 'danger');
      if (s.integrity <= 0 && s.phase !== 'lost' && !s.isDemo) this.endBattle(false);
    }

    /* ------------------------------------------------------------------ */
    /* 更新：敌人辅助                                                      */
    /* ------------------------------------------------------------------ */
    onEnemyEnterCell(e, key, prevKey, now) {
      const s = this.state;
      if (e.dead) return;
      const cell = s.cells.get(key);
      if (!cell) return;
      if (cell.type === 'node' && !this.isNodePlayerIsolated(key) && !this.isNodeBossBlocked(key)) {
        if (e.kind === 'worm' && e.canClone && !e.hasCloned) this.spawnCloneFromNode(e, key);
      }
      const oldSet = this.getOldSet();
      if (cell.type === 'old' || oldSet.has(key)) {
        if (e.kind === 'trojan') this.revealEnemy(e, 'old');
        else if (e.kind === 'boss_zheying') this.revealEnemy(e, 'old');
      }
    }

    getEnemySpeedFactor(e, oldSet, now) {
      let f = 1;
      if (e.slowUntil > now) f *= Math.max(0.2, 1 - (e.slowFactor || 0));
      const onOld = this.isEnemyOnOld(e, oldSet);
      if (onOld) f *= 0.62;
      return f;
    }

    isEnemyOnOld(e, oldSet) {
      const s = this.state;
      const keys = [e.curKey, e.nextKey];
      for (const k of keys) {
        if (!k) continue;
        const c = s.cells.get(k);
        if (!c) continue;
        if (c.type === 'old' || (oldSet && oldSet.has(k) && (c.type === 'lane' || c.type === 'old'))) return true;
      }
      return false;
    }

    routeRemaining(e) {
      if (!e) return 999;
      if (e.flying) {
        const ex = this.state.exitByKey[e.exitKey]; if (!ex) return 999;
        return Math.hypot(ex.x - e.x, ex.z - e.z);
      }
      let rem = 0;
      if (e.nextKey) { const c = this.state.cells.get(e.nextKey); if (c) rem += Math.hypot(c.x - e.x, c.z - e.z); }
      if (e.tail) rem += e.tail.length;
      if (e.blockedBy) rem += 0.4;
      if (e.mode === 'lured' || e.mode === 'assault') rem += 2.5;
      return rem;
    }

    updateEnemyRansomware(e, dt, now) {
      if (e.kind !== 'ransomware' || e.dead) return;
      if (e.trapUntil > now) return;
      const def = e.def.ranged, s = this.state;
      e.rangedTimer -= dt;
      if (e.rangedTimer > 0) return;
      const range = def.range;
      let best = null, bestHoneypot = null, bestDist = Infinity;
      for (const t of s.towers.values()) {
        if (!t.alive) continue;
        const d = Math.hypot(t.gx - e.x, t.gz - e.z);
        if (d > range) continue;
        if (t.type === 'honeypot') {
          if (!bestHoneypot || d < bestHoneypot._d) { bestHoneypot = t; bestHoneypot._d = d; }
        } else if (!best || d < bestDist) { best = t; bestDist = d; }
      }
      let target = bestHoneypot || best;
      if (target) {
        this.emit('enemyRanged', { enemyId: e.id, towerId: target.id, kind: 'ransom', gx: e.x, gz: e.z, tx: target.gx, tz: target.gz, encrypt: target.type !== 'honeypot' });
        this.damageTower(target, def.dmg * (1 + s.waveIndex * 0.025), e, { encrypt: def.encrypt });
        e.rangedTimer = def.interval;
      } else {
        e.rangedTimer = 0.18;
      }
    }

    updateLuredEnemy(e, dt, now, blocked, oldSet) {
      const s = this.state, t = s.towers.get(e.luredBy);
      if (!t || !t.alive) { this.returnEnemyToRoute(e); return; }
      if (e.trapUntil > now) return;
      const dx = e.lureX - e.x, dz = e.lureZ - e.z, d = Math.hypot(dx, dz);
      if (d > 0.04) {
        const sp = e.def.speed * (e.speedMul || 1) * 0.95 * dt;
        if (sp >= d) { e.x = e.lureX; e.z = e.lureZ; } else { e.x += dx / d * sp; e.z += dz / d * sp; e.dirX = dx / d; e.dirZ = dz / d; }
      }
      const distTower = Math.hypot(t.gx - e.x, t.gz - e.z);
      const meleeRange = e.kind === 'ransomware' ? e.def.ranged.range : 1.05;
      if (distTower <= meleeRange) {
        if (e.kind === 'ransomware') {
          // ranged attack is handled once per frame in updateEnemy
        } else {
          e.attackTimer -= dt;
          if (e.attackTimer <= 0) {
            const atk = e.def.melee || { dmg: 10, interval: 0.7 };
            this.emit('enemyAttack', { enemyId: e.id, towerId: t.id, kind: 'melee', gx: e.x, gz: e.z, tx: t.gx, tz: t.gz });
            this.damageTower(t, atk.dmg * (1 + s.waveIndex * 0.02), e, {});
            e.attackTimer = atk.interval;
          }
        }
      }
    }

    updateAssaultEnemy(e, dt, now, blocked, oldSet) {
      const s = this.state, a = e.assault;
      if (!a) { e.mode = 'route'; return; }
      // Validate target still isolated and device exists
      const dev = this.getNodeDevice(a.nodeKey);
      const stillIso = this.isNodePlayerIsolated(a.nodeKey);
      if (!dev || !stillIso) { this.releaseAssault(e); return; }
      if (e.trapUntil > now) return;
      if (!a.stage || a.stage === 'approach') {
        const path = a.path;
        if (!path || a.idx >= path.length) {
          a.stage = 'attack'; a.nextHitAt = s.simTime + 0.35; return;
        }
        const tgt = s.cells.get(path[a.idx]);
        if (!tgt) { this.releaseAssault(e); return; }
        const dx = tgt.x - e.x, dz = tgt.z - e.z, d = Math.hypot(dx, dz);
        const sp = e.def.speed * (e.speedMul || 1) * 1.05 * dt;
        if (d <= sp + 1e-5) {
          e.x = tgt.x; e.z = tgt.z; e.dirX = dx / (d || 1); e.dirZ = dz / (d || 1); a.idx++;
          if (a.idx >= path.length) { a.stage = 'attack'; a.nextHitAt = s.simTime + 0.35; }
        } else {
          e.x += dx / d * sp; e.z += dz / d * sp; e.dirX = dx / d; e.dirZ = dz / d;
        }
      } else {
        if (a.nextHitAt == null) a.nextHitAt = s.simTime + 0.3;
        if (s.simTime >= a.nextHitAt) {
          const nd = e.def.nodeAttack || { dmg: 36, interval: 1.7, isolatorDmg: 70 };
          this.emit('enemyAttack', { enemyId: e.id, towerId: dev.kind === 'tower' ? dev.tower.id : null, isolatorId: dev.kind === 'isolator' ? dev.isolator.id : null, nodeKey: a.nodeKey, kind: 'node', gx: e.x, gz: e.z, tx: s.cells.get(a.nodeKey).x, tz: s.cells.get(a.nodeKey).z });
          const scale = 1 + s.waveIndex * 0.022;
          if (dev.kind === 'tower') {
            this.damageTower(dev.tower, nd.dmg * scale, e, {});
          } else {
            this.damageIsolator(dev.isolator, nd.isolatorDmg * scale, e, {});
          }
          a.nextHitAt = s.simTime + nd.interval;
        }
      }
    }

    returnEnemyToRoute(e) {
      const s = this.state;
      if (!e || e.dead) return;
      if (e.luredBy) { const ht = s.towers.get(e.luredBy); if (ht) ht.luredIds.delete(e.id); e.luredBy = null; }
      if (e.assault) e.assault = null;
      if (e.flying) return;
      const blocked = this.getBlockedSet(), oldSet = this.getOldSet();
      const best = this.chooseEnemyReturnCell(e, blocked, oldSet);
      if (!best) { e.mode = 'route'; e.nextKey = null; e.tail = []; return; }
      const tgt = s.cells.get(best.key);
      const atCenter = dist2(e.x, e.z, tgt.x, tgt.z) < 0.0025;
      if (atCenter) {
        e.x = tgt.x; e.z = tgt.z; e.curKey = best.key; e.mode = 'route'; e.nextKey = null; e.tail = [];
        if (tgt.type === 'exit') { this.leakEnemy(e); return; }
        this.rerouteEnemy(e, blocked, oldSet);
      } else {
        e.mode = 'returning'; e.returnTarget = { key: best.key, x: tgt.x, z: tgt.z }; e.pendingPath = best.path;
      }
    }

    releaseAssault(e) {
      if (!e || e.dead) return;
      e.assault = null;
      this.returnEnemyToRoute(e);
    }

    releaseAssaultsForNode(nodeKey) {
      const s = this.state;
      for (const e of s.enemies.values()) {
        if (e.dead) continue;
        if ((e.mode === 'assault' && e.assault && e.assault.nodeKey === nodeKey)) this.releaseAssault(e);
      }
    }

    damageIsolator(iso, amount, source, opts) {
      const s = this.state;
      if (!iso || !iso.alive) return;
      iso.hp -= amount;
      this.emit('isolatorHit', { isolatorId: iso.id, key: iso.key, gx: iso.gx, gz: iso.gz, amount: amount });
      if (iso.hp <= 0) this.removeIsolator(iso, 'destroyed');
    }

    removeIsolator(iso, reason) {
      const s = this.state;
      if (!iso || !iso.alive) return;
      iso.alive = false; iso.hp = 0;
      s.isolators.delete(iso.id);
      this.emit('isolatorRemove', { isolatorId: iso.id, key: iso.key, gx: iso.gx, gz: iso.gz, reason: reason || 'expired' });
      this.releaseAssaultsForNode(iso.key);
      this.markNodeReleased(iso.key);
      this.recomputeRoutes(reason === 'destroyed' ? '隔离器被摧毁' : '隔离器到期');
      if (reason === 'destroyed') this.log('应急隔离器被摧毁，节点恢复直通。', 'warn');
    }

    isHoneypotLureable(e) {
      if (e.dead || e.flying || e.boss) return false;
      if (e.kind === 'worm' || e.kind === 'ransomware') return true;
      if (e.kind === 'flood') return true;
      if (e.kind === 'trojan') return e.revealed; // 伪装状态下不会被蜜罐吸引
      return false;
    }

    scanHoneypots(now) {
      const s = this.state;
      for (const t of s.towers.values()) {
        if (!t.alive || t.type !== 'honeypot') continue;
        const stats = this.getTowerStats(t);
        const r = stats.lureRadius;
        for (const e of s.enemies.values()) {
          if (!this.isHoneypotLureable(e)) continue;
          if (e.trapUntil > now) continue;
          const d = Math.hypot(e.x - t.gx, e.z - t.gz);
          if (d > r) continue;
          if (e.luredBy === t.id) continue;
          if (e.luredBy) continue; // already lured by another honeypot
          if (e.mode === 'assault' && e.trapUntil > now) continue;
          // release firewall reservation if any
          if (e.blockedBy) {
            const ft = s.towers.get(e.blockedBy); if (ft) ft.blockedIds.delete(e.id);
            e.blockedBy = null;
          }
          if (e.assault) e.assault = null;
          e.mode = 'lured'; e.luredBy = t.id; e.luredAt = now; e.trapUntil = 0; e.trappedBy = null;
          const standoff = e.kind === 'ransomware' ? 2.25 : 0.82;
          let dx = e.x - t.gx, dz = e.z - t.gz; let dd = Math.hypot(dx, dz);
          if (dd < 0.12) { dx = 1; dz = 0; dd = 1; }
          e.lureX = t.gx + dx / dd * standoff; e.lureZ = t.gz + dz / dd * standoff;
          t.luredIds.add(e.id);
          this.emit('enemyLured', { enemyId: e.id, towerId: t.id, kind: e.kind, gx: e.x, gz: e.z, tx: t.gx, tz: t.gz });
        }
      }
    }

    scanFloods(now) {
      const s = this.state;
      // Gather active isolated nodes with devices
      const devices = [];
      for (const node of s.nodes) {
        const dev = this.getNodeDevice(node.key);
        if (dev && this.isNodePlayerIsolated(node.key)) devices.push({ key: node.key, x: node.x, z: node.z, dev: dev });
      }
      if (!devices.length) return;
      const blocked = this.getBlockedSet(), oldSet = this.getOldSet();
      for (const e of s.enemies.values()) {
        if (e.dead || e.kind !== 'flood' || e.flying || e.boss) continue;
        if (e.mode !== 'route' || e.blockedBy || e.trapUntil > now) continue;
        let best = null, bestD = Infinity;
        for (const dv of devices) {
          const d = dist2(e.x, e.z, dv.x, dv.z);
          if (d <= 4.8 * 4.8 && d < bestD) { best = dv; bestD = d; }
        }
        if (!best) continue;
        // find a passable neighbor and path
        const nodeCell = s.cells.get(best.key);
        const nbrs = [];
        for (const dir of DIRS) {
          const nc = s.cells.get(cellKey(nodeCell.x + dir[0], nodeCell.z + dir[1]));
          if (!nc || !WALKABLE[nc.type] || blocked.has(nc.key)) continue;
          nbrs.push(nc);
        }
        nbrs.sort((a, b) => dist2(a.x, a.z, e.x, e.z) - dist2(b.x, b.z, e.x, e.z));
        let chosen = null;
        for (const nc of nbrs) {
          const startKeyForPath = e.curKey;
          if (!startKeyForPath) continue;
          const p = this.pathToCell(startKeyForPath, nc.key, blocked, oldSet);
          if (p) { chosen = { neighbor: nc, path: p.path }; break; }
        }
        if (!chosen) continue;
        // remove firewall block if none; already not blocked
        e.mode = 'assault';
        e.assault = { nodeKey: best.key, neighborKey: chosen.neighbor.key, path: chosen.path.slice(), idx: (chosen.path.length > 1 ? 1 : 0), stage: chosen.path.length > 1 ? 'approach' : 'attack', nextHitAt: now + 0.4 };
        this.emit('floodAssault', { enemyId: e.id, nodeKey: best.key, gx: e.x, gz: e.z });
      }
    }

    updateEnemy(e, dt, now, blocked, oldSet) {
      const s = this.state;
      if (e.dead) return;
      // Trapped enemies
      if (e.trapUntil > now) {
        return;
      }
      if (e.kind === 'ransomware') this.updateEnemyRansomware(e, dt, now);
      if (e.kind === 'hotspot') {
        // Flying: straight to exit cell
        const ex = s.exitByKey[e.exitKey];
        if (!ex) { e.dead = true; return; }
        const speedFactor = e.slowUntil > now ? Math.max(0.3, 1 - e.slowFactor) : 1;
        const dx = ex.x - e.x, dz = ex.z - e.z, d = Math.hypot(dx, dz);
        const sp = e.def.speed * (e.speedMul || 1) * speedFactor * dt;
        if (d <= sp + 0.02) { e.x = ex.x; e.z = ex.z; e.dirX = dx / (d || 1); e.dirZ = dz / (d || 1); this.leakEnemy(e); return; }
        e.x += dx / d * sp; e.z += dz / d * sp; e.dirX = dx / d; e.dirZ = dz / d;
        return;
      }
      if (e.mode === 'lured') { this.updateLuredEnemy(e, dt, now, blocked, oldSet); return; }
      if (e.mode === 'assault') { this.updateAssaultEnemy(e, dt, now, blocked, oldSet); return; }
      if (e.mode === 'returning') {
        const rt = e.returnTarget;
        if (!rt) { e.mode = 'route'; return; }
        const dx = rt.x - e.x, dz = rt.z - e.z, d = Math.hypot(dx, dz);
        const sp = e.def.speed * (e.speedMul || 1) * 1.0 * dt;
        if (d <= sp + 0.02) {
          e.x = rt.x; e.z = rt.z; e.curKey = rt.key; e.mode = 'route'; e.nextKey = null; e.tail = [];
          this.onEnemyEnterCell(e, rt.key, null, now);
          const c = s.cells.get(rt.key);
          if (c && c.type === 'exit') { this.leakEnemy(e); return; }
          this.rerouteEnemy(e, blocked, oldSet);
        } else {
          e.x += dx / d * sp; e.z += dz / d * sp; e.dirX = dx / d; e.dirZ = dz / d;
        }
        return;
      }
      // route mode
      if (e.blockedBy) {
        const ft = s.towers.get(e.blockedBy);
        if (!ft || !ft.alive) {
          e.blockedBy = null; e.pendingReroute = false;
          this.rerouteEnemy(e, blocked, oldSet);
        } else {
          const cell = s.cells.get(e.curKey);
          // reveal hidden if blocked
          if (e.kind === 'trojan') this.revealEnemy(e, 'block');
          if (e.kind === 'boss_zheying' && e.bossPhase === 0) this.revealEnemy(e, 'block');
          if (e.kind !== 'ransomware') {
            e.attackTimer -= dt;
            if (e.attackTimer <= 0) {
              const atk = e.def.melee || { dmg: 12, interval: 0.7 };
              this.emit('enemyAttack', { enemyId: e.id, towerId: ft.id, kind: 'melee', gx: e.x, gz: e.z, tx: ft.gx, tz: ft.gz });
              this.damageTower(ft, atk.dmg * (1 + s.waveIndex * 0.022), e, {});
              e.attackTimer = atk.interval;
            }
          }
          return;
        }
      }
      // Move along route
      let remaining = e.def.speed * (e.speedMul || 1) * this.getEnemySpeedFactor(e, oldSet, now) * dt;
      let guard = 0;
      while (remaining > 1e-7 && !e.dead && guard++ < 8) {
        if (e.nextKey == null || e.nextKey === undefined) {
          if (e.nextKey === null && e.curKey && s.cells.get(e.curKey) && s.cells.get(e.curKey).type === 'exit') { this.leakEnemy(e); return; }
          if (!e.tail || !e.tail.length) {
            const cc = s.cells.get(e.curKey);
            if (cc && cc.type === 'exit') { this.leakEnemy(e); return; }
            // recompute
            this.rerouteEnemy(e, blocked, oldSet);
            if (!e.nextKey) break;
          } else {
            e.nextKey = e.tail.shift();
          }
        }
        const targetKey = e.nextKey;
        const tgt = s.cells.get(targetKey);
        if (!tgt) { this.rerouteEnemy(e, blocked, oldSet); break; }
        // firewall blocking check (only when target differs from current cell, i.e., moving into target)
        if (targetKey !== e.curKey) {
          const ft = this.towerAt(targetKey);
          if (ft && ft.alive && ft.type === 'firewall' && ft.cellType === 'lane') {
            if (this.canBlockEnemy(ft, e)) {
              this.reserveBlock(ft, e);
              // stop at current cell center for clarity
              const cc = s.cells.get(e.curKey);
              if (cc) { e.x = cc.x; e.z = cc.z; }
              break;
            }
          }
        }
        const dx = tgt.x - e.x, dz = tgt.z - e.z, d = Math.hypot(dx, dz);
        if (d <= 1e-6) {
          // at cell center; trigger arrival if not already
          e.curKey = targetKey;
          if (tgt.type === 'exit') { this.leakEnemy(e); return; }
          if (e.tail && e.tail.length) e.nextKey = e.tail.shift(); else { e.nextKey = null; break; }
          continue;
        }
        if (remaining >= d - 1e-7) {
          e.x = tgt.x; e.z = tgt.z;
          const prevKey = e.curKey; e.curKey = targetKey;
          e.dirX = dx / d; e.dirZ = dz / d;
          remaining -= d;
          this.onEnemyEnterCell(e, targetKey, prevKey, now);
          if (e.dead) return;
          if (tgt.type === 'exit') { this.leakEnemy(e); return; }
          if (e.mode !== 'route') return;
          if (e.tail && e.tail.length) e.nextKey = e.tail.shift(); else e.nextKey = null;
          // if arrived at node and clone spawned, continue
          if (e.nextKey === null) break;
        } else {
          e.x += dx / d * remaining; e.z += dz / d * remaining; e.dirX = dx / d; e.dirZ = dz / d;
          // reveal when crossing an old lane (oldSet) even before reaching center
          if (e.kind === 'trojan' || (e.kind === 'boss_zheying' && e.bossPhase === 0)) {
            if (tgt.type === 'old' || oldSet.has(targetKey)) this.revealEnemy(e, 'old');
          }
          remaining = 0;
        }
      }
    }

    canBlockEnemy(ft, e) {
      if (e.flying || e.blockCost === 0) return false;
      if (ft.blockedIds.has(e.id)) return true;
      let used = 0;
      for (const id of ft.blockedIds) { const x = this.state.enemies.get(id); if (x && !x.dead) used += x.blockCost; }
      const stats = this.getTowerStats(ft);
      return used + e.blockCost <= stats.cap;
    }

    reserveBlock(ft, e) {
      if (ft.blockedIds.has(e.id)) return;
      ft.blockedIds.add(e.id);
      e.blockedBy = ft.id; e.attackTimer = Math.min(e.attackTimer || 0.3, 0.45);
      if (e.kind === 'trojan') this.revealEnemy(e, 'block');
      if (e.kind === 'boss_zheying' && e.bossPhase === 0) this.revealEnemy(e, 'block');
      this.emit('blocked', { enemyId: e.id, towerId: ft.id, kind: e.kind, gx: e.x, gz: e.z });
    }

    /* ------------------------------------------------------------------ */
    /* 更新：塔与 Boss                                                     */
    /* ------------------------------------------------------------------ */
    findTargetInCone(t, stats, validFn) {
      const s = this.state, now = s.simTime;
      const fx = Math.cos(t.facing), fz = Math.sin(t.facing);
      const cosHalf = Math.cos(stats.cone * Math.PI / 180);
      let best = null, bestRem = Infinity;
      for (const e of s.enemies.values()) {
        if (e.dead) continue;
        if (validFn && !validFn(e)) continue;
        if (e.kind === 'trojan' && !e.revealed) continue;
        if (e.kind === 'boss_zheying' && e.bossPhase === 0 && !e.revealed && !(e.detectedUntil > now)) continue;
        const dx = e.x - t.gx, dz = e.z - t.gz, d = Math.hypot(dx, dz);
        if (d > stats.range + 0.05 || d < 0.05) continue;
        const dot = (dx * fx + dz * fz) / d;
        if (dot < cosHalf - 1e-6) continue;
        const rem = this.routeRemaining(e);
        if (rem < bestRem) { bestRem = rem; best = e; }
      }
      return best;
    }

    updateTowers(dt, now, blocked, oldSet) {
      const s = this.state;
      let repairFxTargets = [];
      for (const t of Array.from(s.towers.values())) {
        if (!t.alive) continue;
        // expire shield
        if (t.shield > 0 && t.shieldUntil <= now) { t.shield = 0; t.shieldUntil = 0; this.emit('towerShieldEnd', { towerId: t.id, key: t.key, gx: t.gx, gz: t.gz }); }
        const encrypted = t.encryptedUntil > now;
        const def = C.TOWER_TYPES[t.type];
        const stats = this.getTowerStats(t);
        // Sandbox detection is passive and continues even while encrypted? Encryption stops attack; detection is part of device. Keep detection active.
        if (t.type === 'sandbox') {
          const r2 = stats.range * stats.range;
          for (const e of s.enemies.values()) {
            if (e.dead || e.flying) continue;
            if (dist2(e.x, e.z, t.gx, t.gz) > r2) continue;
            if (e.kind === 'trojan' && !e.revealed) this.revealEnemy(e, 'sandbox');
            else if (e.kind === 'boss_zheying' && e.bossPhase === 0) this.revealEnemy(e, 'sandbox');
          }
        }
        if (encrypted) continue;
        if (t.type === 'repair') {
          const r2 = stats.range * stats.range;
          let healedAny = false;
          for (const ally of s.towers.values()) {
            if (!ally.alive || ally.id === t.id) continue;
            if (dist2(ally.gx, ally.gz, t.gx, t.gz) > r2) continue;
            if (ally.hp < ally.maxHp - 0.01) {
              const before = ally.hp;
              ally.hp = Math.min(ally.maxHp, ally.hp + stats.heal * dt);
              const amount = ally.hp - before;
              t.healDone += amount; s.stats.towersRepaired = s.stats.towersRepaired;
              healedAny = true;
              if (!repairFxTargets.some((x) => x.id === ally.id)) repairFxTargets.push({ id: ally.id, x: ally.gx, z: ally.gz });
            }
          }
          if (healedAny && now >= t.repairFxAt) {
            t.repairFxAt = now + 0.38;
            this.emit('towerHeal', { towerId: t.id, gx: t.gx, gz: t.gz, targets: s.towers.values() ? Array.from(s.towers.values()).filter((a) => a.alive && a.id !== t.id && a.hp < a.maxHp - 0.01 && dist2(a.gx, a.gz, t.gx, t.gz) <= r2).map((a) => a.id) : [] });
          }
          continue;
        }
        if (t.type === 'gateway') continue;
        t.fireTimer -= dt;
        if (t.fireTimer > 0) continue;
        if (t.type === 'firewall') {
          let target = null, bestRem = Infinity;
          if (t.cellType === 'lane') {
            for (const id of t.blockedIds) {
              const e = s.enemies.get(id);
              if (!e || e.dead) continue;
              const rem = this.routeRemaining(e);
              if (rem < bestRem) { bestRem = rem; target = e; }
            }
          } else {
            const r = def.nodeRange || 1.45;
            for (const e of s.enemies.values()) {
              if (e.dead || e.flying) continue;
              if (!this.isTargetableSingle(e, now)) continue;
              if (dist2(e.x, e.z, t.gx, t.gz) > r * r) continue;
              const rem = this.routeRemaining(e);
              if (rem < bestRem) { bestRem = rem; target = e; }
            }
          }
          if (target) {
            this.emit('towerShoot', { towerId: t.id, kind: t.type, style: t.cellType === 'lane' ? 'firewallLane' : 'firewallNode', targetId: target.id, gx: t.gx, gz: t.gz, tx: target.x, tz: target.z, level: t.level });
            this.damageEnemy(target, stats.atk, { tower: t });
            t.recoilUntil = now + 0.18; t.fireTimer = stats.rate;
            t.aimAngle = Math.atan2(target.z - t.gz, target.x - t.gx);
          } else {
            t.fireTimer = 0.08;
          }
          continue;
        }
        if (t.type === 'honeypot') continue; // passive handled by scan
        if (t.type === 'sandbox') {
          const targets = [];
          const r2 = stats.range * stats.range;
          for (const e of s.enemies.values()) {
            if (e.dead || e.flying) continue;
            if (dist2(e.x, e.z, t.gx, t.gz) <= r2) targets.push(e);
          }
          if (targets.length) {
            this.emit('towerShoot', { towerId: t.id, kind: 'sandbox', style: 'sandbox', gx: t.gx, gz: t.gz, radius: stats.range, level: t.level, targets: targets.map((e) => e.id) });
            for (const e of targets.slice()) this.damageEnemy(e, stats.atk, { tower: t });
            t.recoilUntil = now + 0.25; t.fireTimer = stats.rate;
          } else t.fireTimer = 0.1;
          continue;
        }
        if (t.type === 'interceptor') {
          const target = this.findTargetInCone(t, stats);
          if (target) {
            let targets = [target];
            let style = t.branch === 'pierce' ? 'pierce' : (t.branch === 'suppress' ? 'suppress' : 'interceptor');
            if (t.branch === 'pierce') {
              const px = target.x - t.gx, pz = target.z - t.gz, pd = Math.hypot(px, pz) || 1;
              const ux = px / pd, uz = pz / pd;
              const cand = [];
              for (const e of s.enemies.values()) {
                if (e.dead || e.id === target.id) continue;
                if (e.kind === 'trojan' && !e.revealed) continue;
                if (e.kind === 'boss_zheying' && e.bossPhase === 0 && !e.revealed && !(e.detectedUntil > now)) continue;
                const dx = e.x - t.gx, dz = e.z - t.gz;
                const proj = dx * ux + dz * uz;
                if (proj < 0.3 || proj > stats.range + 0.1) continue;
                const perp = Math.abs(dx * uz - dz * ux);
                if (perp > 0.58) continue;
                cand.push({ e: e, proj: proj });
              }
              cand.sort((a, b) => a.proj - b.proj);
              targets = [target];
              for (const c of cand) { if (targets.length >= (stats.pierce || 4)) break; if (c.e !== target) targets.push(c.e); }
              targets = targets.slice(0, stats.pierce || 4);
            }
            this.emit('towerShoot', {
              towerId: t.id, kind: 'interceptor', style: style, targetId: target.id, targetIds: targets.map((e) => e.id),
              gx: t.gx, gz: t.gz, tx: target.x, tz: target.z, facing: t.facing, range: stats.range, level: t.level, branch: t.branch
            });
            for (const e of targets) {
              if (e.dead) continue;
              if (t.branch === 'suppress') {
                e.slowUntil = Math.max(e.slowUntil || 0, now + stats.slowDur);
                e.slowFactor = Math.max(e.slowFactor || 0, stats.slow);
                this.emit('slowed', { enemyId: e.id, gx: e.x, gz: e.z });
              }
              this.damageEnemy(e, stats.atk, { tower: t });
            }
            t.recoilUntil = now + (t.branch === 'suppress' ? 0.09 : 0.22);
            t.fireTimer = stats.rate;
            t.aimAngle = Math.atan2(target.z - t.gz, target.x - t.gx);
          } else t.fireTimer = 0.06;
          continue;
        }
      }
    }

    updatePackers(dt, now) {
      const s = this.state;
      this._packerAcc += dt;
      // remove aura contributions from dead packers
      const packers = [];
      for (const e of s.enemies.values()) {
        if (e.dead || e.kind !== 'packer') continue;
        if (!e.shieldedSet) e.shieldedSet = new Set();
        packers.push(e);
      }
      // For each packer, manage membership
      const aura = C.ENEMY_TYPES.packer.aura;
      for (const p of packers) {
        const r2 = aura.radius * aura.radius;
        for (const e of s.enemies.values()) {
          if (e.dead || e.flying || e === p) continue;
          const inAura = dist2(e.x, e.z, p.x, p.z) <= r2;
          if (inAura) {
            if (!p.shieldedSet.has(e.id)) {
              p.shieldedSet.add(e.id);
              if (e.shield <= 0) {
                e.shield = aura.shield; e.shieldMax = aura.shield; e.shieldOwnerId = p.id;
                this.emit('enemyShield', { enemyId: e.id, sourceId: p.id, gx: e.x, gz: e.z });
              }
            }
          } else {
            if (p.shieldedSet.has(e.id)) {
              p.shieldedSet.delete(e.id);
              if (e.shieldOwnerId === p.id) { e.shieldOwnerId = null; if (e.shield > 0) { e.shield = 0; this.emit('enemyShieldBreak', { enemyId: e.id, gx: e.x, gz: e.z, reason: 'leftAura' }); } }
            }
          }
        }
      }
    }

    setBossPhase(boss, phase, opts) {
      opts = opts || {};
      const s = this.state, now = s.simTime;
      if (!boss || boss.dead || !boss.boss) return;
      if (phase <= boss.bossPhase && !opts.force) return;
      const old = boss.bossPhase;
      boss.bossPhase = phase; boss.phaseShown = phase;
      const def = boss.def;
      this.emit('bossPhase', { bossId: boss.id, kind: boss.kind, phase: phase, prevPhase: old, gx: boss.x, gz: boss.z, name: def.name, phaseName: def.phases[phase] || '' });
      this.log('Boss「' + def.name + '」进入阶段 ' + (phase + 1) + ' · ' + (def.phases[phase] || ''), 'danger');
      if (boss.kind === 'boss_wankui') {
        if (phase >= 1) {
          boss.nextSummonAt = now + 2.2;
          this.summonWormsAroundBoss(boss, 6);
        }
      } else if (boss.kind === 'boss_shenlou') {
        if (phase >= 1) {
          boss.nextStormAt = now + 1.0;
        }
      } else if (boss.kind === 'boss_zheying') {
        if (phase >= 1) { boss.armor = 0.35; boss.permanentReveal = true; boss.revealed = true; }
        if (phase >= 1 && old < 1) {
          const n = opts.trojans != null ? opts.trojans : 4;
          this.summonTrojansAroundBoss(boss, n);
        }
        if (phase >= 2 && old < 2) {
          boss.nextLockAt = now + 0.6;
        }
      }
    }

    summonWormsAroundBoss(boss, count) {
      const s = this.state;
      for (let i = 0; i < count; i++) {
        const w = this.spawnEnemy('worm', boss.entry, {
          startKey: boss.curKey || undefined, isClone: true, canClone: false,
          hpMul: this.hpScaleForWave() * 0.9, exitId: boss.exitId, entry: boss.entry
        });
        if (w) {
          w.x += Math.cos(i / count * Math.PI * 2) * 0.35; w.z += Math.sin(i / count * Math.PI * 2) * 0.35;
          w.nextKey = boss.nextKey; w.tail = (boss.tail || []).slice(); w.exitId = boss.exitId;
          if (w.nextKey) { const n = s.cells.get(w.nextKey); if (n) { const dx = n.x - w.x, dz = n.z - w.z, d = Math.hypot(dx, dz) || 1; w.dirX = dx / d; w.dirZ = dz / d; } }
        }
      }
      this.emit('bossSummon', { bossId: boss.id, kind: 'worm', count: count, gx: boss.x, gz: boss.z });
      this.log('万傀撕裂躯壳，释放出 ' + count + ' 条蠕虫！', 'danger');
    }

    summonTrojansAroundBoss(boss, count) {
      const s = this.state;
      let spawned = 0;
      for (let i = 0; i < count; i++) {
        const tr = this.spawnEnemy('trojan', boss.entry, {
          startKey: boss.curKey || undefined, hpMul: 1.05, revealed: i % 2 === 0, entry: boss.entry, exitId: boss.exitId
        });
        if (tr) {
          spawned++;
          tr.x += Math.cos((i + 0.5) / count * Math.PI * 2) * 0.32; tr.z += Math.sin((i + 0.5) / count * Math.PI * 2) * 0.32;
          tr.nextKey = boss.nextKey; tr.tail = (boss.tail || []).slice(); tr.exitId = boss.exitId;
          if (tr.nextKey) { const n = s.cells.get(tr.nextKey); if (n) { const dx = n.x - tr.x, dz = n.z - tr.z, d = Math.hypot(dx, dz) || 1; tr.dirX = dx / d; tr.dirZ = dz / d; } }
        }
      }
      this.emit('bossSummon', { bossId: boss.id, kind: 'trojan', count: spawned, gx: boss.x, gz: boss.z });
      this.log('蛰影提权后释放了 ' + spawned + ' 个木马！', 'danger');
    }

    findBossRouteAhead(boss) {
      // cells ahead (after nextKey), in order
      const ahead = [];
      if (boss.nextKey) ahead.push(boss.nextKey);
      if (boss.tail) for (const k of boss.tail) ahead.push(k);
      return ahead;
    }

    pickBlackholeCells(boss, blockedSet, oldSet) {
      const s = this.state, ahead = this.findBossRouteAhead(boss);
      const occupied = new Set();
      for (const e of s.enemies.values()) {
        if (e.dead || e.flying) continue;
        if (e.curKey) occupied.add(e.curKey);
        if (e.nextKey) occupied.add(e.nextKey);
      }
      for (let start = 1; start < ahead.length - 1; start++) {
        const len = 2;
        const cells = ahead.slice(start, start + len);
        if (cells.length < 2) continue;
        let valid = true;
        for (const k of cells) {
          const c = s.cells.get(k);
          if (!c || !(c.type === 'lane' || c.type === 'old')) { valid = false; break; }
          if (occupied.has(k) || k === boss.curKey) { valid = false; break; }
        }
        if (!valid) continue;
        const ev = this.evaluateChange({ blockCells: cells });
        if (!ev.ok) continue;
        if (!ev.anyChanged) continue;
        return { cells: cells, ev: ev };
      }
      // fallback: maybe length 1 if needed
      for (let start = 1; start < ahead.length; start++) {
        const cells = ahead.slice(start, start + 1);
        const c = cells.length ? s.cells.get(cells[0]) : null;
        if (!c || !(c.type === 'lane' || c.type === 'old') || occupied.has(cells[0]) || cells[0] === boss.curKey) continue;
        const ev = this.evaluateChange({ blockCells: cells });
        if (ev.ok && ev.anyChanged) return { cells: cells, ev: ev };
      }
      return null;
    }

    pickLockCells(boss, blockedSet, oldSet) {
      const s = this.state, ahead = this.findBossRouteAhead(boss);
      const occupied = new Set();
      for (const e of s.enemies.values()) {
        if (e.dead || e.flying) continue;
        if (e.curKey) occupied.add(e.curKey);
        if (e.nextKey) occupied.add(e.nextKey);
      }
      const isRingCell = (c) => {
        if (!c) return false;
        if (c.type === 'node') return true;
        if ((c.x === 4 || c.x === 12) && c.z >= 2 && c.z <= 8) return true;
        if (c.z === 7 && c.x >= 4 && c.x <= 12) return true;
        return false;
      };
      const lengths = [3, 2, 1];
      for (const L of lengths) {
        for (let start = 1; start < ahead.length; start++) {
          const cells = ahead.slice(start, start + L);
          if (cells.length < L) break;
          let valid = true, ringCount = 0;
          for (const k of cells) {
            const c = s.cells.get(k);
            if (!c || !WALKABLE[c.type] || c.type === 'entrance' || c.type === 'exit') { valid = false; break; }
            if (occupied.has(k) || k === boss.curKey) { valid = false; break; }
            if (isRingCell(c)) ringCount++;
          }
          if (!valid) continue;
          if (L >= 2 && ringCount < Math.min(L, 2)) continue;
          const ev = this.evaluateChange({ blockCells: cells });
          if (!ev.ok || !ev.anyChanged) continue;
          return { cells: cells, ev: ev };
        }
      }
      return null;
    }

    startTelegraph(spec) {
      const s = this.state, now = s.simTime;
      const tg = Object.assign({
        id: 'tg' + (s.nextId++), start: now, until: now + 2.4, altitude: 0, created: now
      }, spec);
      s.telegraphs.push(tg);
      this.emit('telegraph', { telegraphId: tg.id, kind: tg.kind, cells: tg.cells ? tg.cells.slice() : [], label: tg.label, color: tg.color, until: tg.until, gx: tg.gx, gz: tg.gz, bossId: tg.bossId, radius: tg.radius });
      if (tg.announce) this.log(tg.announce, 'warn');
      return tg;
    }

    resolveTelegraph(tg, now) {
      const s = this.state;
      const boss = tg.bossId ? s.enemies.get(tg.bossId) : null;
      if (tg.kind === 'wankuiStrike') {
        const node = s.cells.get(tg.nodeKey);
        const dev = this.getNodeDevice(tg.nodeKey);
        if (dev) {
          this.emit('bossStrike', { kind: 'wankuiStrike', nodeKey: tg.nodeKey, gx: node.x, gz: node.z, bossId: tg.bossId });
          if (dev.kind === 'tower') {
            this.damageTower(dev.tower, 120 + s.waveIndex * 3.0, boss, {});
          } else {
            this.damageIsolator(dev.isolator, 9999, boss, {});
          }
          this.log('万傀的“洪峰”重击了 ' + (node.nodeName || '被隔离节点') + '！', 'danger');
        }
      } else if (tg.kind === 'blackhole') {
        const cells = tg.cells.slice();
        const eff = { id: 'bb' + (s.nextId++), type: 'blackhole', kind: tg.kind, cells: cells, expiresAt: now + 6.5, alive: true, bossId: tg.bossId };
        s.bossBlocks.set(eff.id, eff);
        this.emit('bossBlockAppear', { blockId: eff.id, kind: 'blackhole', cells: cells, x: tg.gx, z: tg.gz, expiresAt: eff.expiresAt, bossId: tg.bossId });
        this.log('蜃楼制造了伪路由黑洞，前方链路被截断通行！', 'danger');
        this.recomputeRoutes('伪路由黑洞');
        if (boss) boss.nextAbilityAt = now + 15;
      } else if (tg.kind === 'ringLock') {
        const cells = tg.cells.slice();
        const eff = { id: 'lk' + (s.nextId++), type: 'lock', kind: tg.kind, cells: cells, expiresAt: now + 8.5, alive: true, bossId: tg.bossId };
        s.bossBlocks.set(eff.id, eff);
        this.emit('bossBlockAppear', { blockId: eff.id, kind: 'ringLock', cells: cells, x: tg.gx, z: tg.gz, expiresAt: eff.expiresAt, bossId: tg.bossId });
        this.log('蛰影锁死了前方一段运维环，通路被切断！', 'danger');
        this.recomputeRoutes('运维环锁死');
        if (boss) boss.nextLockAt = now + 15.5;
      } else if (tg.kind === 'routeStorm') {
        this.doRouteStorm(tg);
      }
    }

    doRouteStorm(tg) {
      const s = this.state, now = s.simTime;
      const center = tg.gx != null ? { x: tg.gx, z: tg.gz } : null;
      const radius = tg.radius || 5.5;
      const hit = [];
      if (center) {
        for (const t of Array.from(s.towers.values())) {
          if (!t.alive) continue;
          if (dist2(t.gx, t.gz, center.x, center.z) > (radius + 0.6) * (radius + 0.6)) continue;
          hit.push({ towerId: t.id, key: t.key, gx: t.gx, gz: t.gz, shieldLost: t.shield || 0 });
          t.shield = 0; t.shieldUntil = 0;
          this.damageTower(t, 22 + s.waveIndex * 1.5, null, {});
        }
      }
      this.emit('routeStorm', { bossId: tg.bossId, gx: center ? center.x : 0, gz: center ? center.z : 0, radius: radius, hit: hit });
      this.log('蜃楼发动“路由风暴”，附近 ' + hit.length + ' 座设备的护盾被削弱！', 'danger');
    }

    updateBosses(dt, now, blocked, oldSet) {
      const s = this.state;
      for (const boss of Array.from(s.enemies.values())) {
        if (boss.dead || !boss.boss) continue;
        const ratio = boss.hp / boss.maxHp;
        // Phase transitions
        if (boss.kind === 'boss_wankui' && boss.bossPhase === 0 && ratio <= 0.6) {
          this.setBossPhase(boss, 1);
        } else if (boss.kind === 'boss_shenlou' && boss.bossPhase === 0 && ratio <= 0.6) {
          this.setBossPhase(boss, 1);
        } else if (boss.kind === 'boss_zheying') {
          if (boss.bossPhase === 0 && ratio <= 0.75) this.setBossPhase(boss, 1);
          if (boss.bossPhase === 1 && ratio <= 0.4) this.setBossPhase(boss, 2);
        }
        // Don't start new abilities while one of this boss's telegraphs is active
        let hasTg = s.telegraphs.some((tg) => tg.bossId === boss.id && tg.until > now);
        if (boss.kind === 'boss_wankui') {
          if (boss.bossPhase >= 1 && now >= boss.nextSummonAt) {
            boss.nextSummonAt = now + 14;
            this.summonWormsAroundBoss(boss, 4);
          }
          if (!hasTg && now >= boss.nextAbilityAt) {
            const target = this.pickWankuiTarget(boss, blocked);
            if (target) {
              this.startTelegraph({
                kind: 'wankuiStrike', bossId: boss.id, nodeKey: target.key, cells: [target.key], gx: target.x, gz: target.z,
                until: now + 2.3, label: '洪峰冲击', color: '#ff5a3c',
                announce: '万傀正在汇聚“洪峰”，目标：' + (target.nodeName || '被隔离节点') + '！'
              });
              boss.nextAbilityAt = now + 15;
            } else {
              boss.nextAbilityAt = now + 3.5;
            }
          }
        } else if (boss.kind === 'boss_shenlou') {
          if (boss.bossPhase >= 1 && now >= boss.nextStormAt) {
            boss.nextStormAt = now + 17;
            this.emit('bossStormWarn', { bossId: boss.id, gx: boss.x, gz: boss.z, radius: 5.5, until: now + 1.6 });
            this.log('蜃楼开始凝聚“路由风暴”，附近护盾即将被削弱！', 'warn');
            // resolve storm after warning simply via telegraph
            this.startTelegraph({
              kind: 'routeStorm', bossId: boss.id, gx: boss.x, gz: boss.z, radius: 5.5, cells: [], until: now + 1.6,
              label: '路由风暴', color: '#d06bff', announce: null
            });
            hasTg = true;
            boss.nextAbilityAt = Math.max(boss.nextAbilityAt, now + 7);
          }
          if (!hasTg && now >= boss.nextAbilityAt) {
            const pick = this.pickBlackholeCells(boss, blocked, oldSet);
            if (pick) {
              const mid = this.avgCell(pick.cells);
              this.startTelegraph({
                kind: 'blackhole', bossId: boss.id, cells: pick.cells, until: now + 2.5, gx: mid.x, gz: mid.z,
                label: '伪路由 · 黑洞', color: '#b06bff',
                announce: '蜃楼正在前方链路编织“伪路由”黑洞，预警位置：' + pick.cells.join(' / ')
              });
            } else {
              boss.nextAbilityAt = now + 4;
            }
          }
        } else if (boss.kind === 'boss_zheying') {
          if (boss.bossPhase >= 2 && !hasTg && now >= boss.nextLockAt) {
            const pick = this.pickLockCells(boss, blocked, oldSet);
            if (pick) {
              const mid = this.avgCell(pick.cells);
              this.startTelegraph({
                kind: 'ringLock', bossId: boss.id, cells: pick.cells, until: now + 2.5, gx: mid.x, gz: mid.z,
                label: '运维环锁死', color: '#ff4d4d',
                announce: '蛰影锁定前方 ' + pick.cells.length + ' 格运维环，即将切断该段通路！'
              });
            } else {
              boss.nextLockAt = now + 3;
            }
          }
        }
      }
    }

    pickWankuiTarget(boss, blocked) {
      const s = this.state;
      let best = null, bestD = Infinity;
      for (const node of s.nodes) {
        const dev = this.getNodeDevice(node.key);
        if (!dev || !this.isNodePlayerIsolated(node.key)) continue;
        const d = dist2(node.x, node.z, boss.x, boss.z);
        if (d < bestD) { bestD = d; best = node; }
      }
      return best;
    }

    avgCell(keys) {
      const s = this.state; let x = 0, z = 0, n = 0;
      for (const k of keys) { const c = s.cells.get(k); if (c) { x += c.x; z += c.z; n++; } }
      return n ? { x: x / n, z: z / n } : { x: 0, z: 0 };
    }

    /* ------------------------------------------------------------------ */
    /* 主更新循环                                                          */
    /* ------------------------------------------------------------------ */
    update(dt) {
      const s = this.state;
      if (!s || s.paused || s.phase === 'won' || s.phase === 'lost') return;
      dt = Math.max(0, dt);
      if (dt <= 0) return;
      s.simTime += dt; s.stats.playTime += dt;
      const now = s.simTime;
      let routesDirty = false, routeReason = '地形变化';

      // Passive compute
      s.accCompute += s.mapDef.computeRate * dt;
      while (s.accCompute >= 1) { s.accCompute -= 1; this.addCompute(1, 'passive'); }

      // Expire isolators
      for (const iso of Array.from(s.isolators.values())) {
        if (!iso.alive) continue;
        if (iso.expiresAt <= now) this.removeIsolator(iso, 'expired');
      }
      // Expire downgrades
      for (const d of Array.from(s.downgrades.values())) {
        if (!d.alive) continue;
        if (d.expiresAt <= now) {
          d.alive = false; s.downgrades.delete(d.id);
          this.emit('itemExpire', { itemId: 'protocol_downgrade', id: d.id, cells: d.cells.slice(), gx: d.gx, gz: d.gz });
          this.log('协议降级到期，链路恢复现代协议。', 'info');
          this.recomputeRoutes('协议降级结束');
        }
      }
      // Expire boss blocks
      for (const b of Array.from(s.bossBlocks.values())) {
        if (!b.alive) continue;
        if (b.expiresAt <= now) {
          b.alive = false; s.bossBlocks.delete(b.id);
          this.emit('bossBlockGone', { blockId: b.id, kind: b.kind, cells: b.cells.slice(), gx: b.gx, gz: b.gz });
          this.log(b.kind === 'blackhole' ? '伪路由黑洞消退，链路恢复通行。' : '运维环锁死解除，通路恢复。', 'info');
          this.recomputeRoutes(b.kind === 'blackhole' ? '伪路由消退' : '锁死解除');
        }
      }
      // Telegraphs
      for (let i = s.telegraphs.length - 1; i >= 0; i--) {
        const tg = s.telegraphs[i];
        if (now >= tg.until) {
          s.telegraphs.splice(i, 1);
          this.resolveTelegraph(tg, now);
        }
      }

      // Phase/timing and wave spawning
      if (s.phase === 'prep') {
        s.prepTime -= dt;
        if (s.prepTime <= 0) { s.prepTime = 0; this.startWave(); }
      }
      if (s.phase === 'wave' && !s.isDemo) {
        s.waveTime += dt;
        this.processWaveSpawns();
      } else if (s.isDemo) {
        s.waveTime += dt;
      }
      this.processScenarioSpawns(now);

      // Hold intel while fighting
      if (s.phase === 'wave' && s.waveActive && !s.isDemo) {
        let held = 0;
        for (const t of s.towers.values()) {
          if (t.alive && t.cellType === 'node' && GROUND_BLOCK_TYPES[t.type]) held++;
        }
        s.holdNodes = held;
        if (held > 0) {
          s.accHold += dt * held;
          while (s.accHold >= 2.2) {
            s.accHold -= 2.2;
            const inc = 1;
            this.addIntel(inc, 'hold');
            s.stats.barricadesHeld += inc;
            if (s.stats.barricadesHeld % 5 === 1) this.log('隔离节点持续受控，回收情报 +1。', 'intel');
          }
        }
      } else s.accHold = 0;

      let blocked = this.getBlockedSet(), oldSet = this.getOldSet();

      // Boss abilities
      this.updateBosses(dt, now, blocked, oldSet);

      // Towers and encounters
      this.updateTowers(dt, now, blocked, oldSet);
      this.updatePackers(dt, now);

      // Scanning (lures and flood assaults) — spread over frames
      this._honeypotScanAcc += dt;
      if (this._honeypotScanAcc >= 0.12) { this._honeypotScanAcc = 0; this.scanHoneypots(now); }
      this._floodScanAcc += dt;
      if (this._floodScanAcc >= 0.28) { this._floodScanAcc = 0; this.scanFloods(now); }

      // Enemies
      // snapshot to avoid mutation issues (clones/boss summon add during loop)
      const enemiesNow = Array.from(s.enemies.values());
      for (const e of enemiesNow) {
        if (!e || e.dead) continue;
        // track old reveal for lured/assault? terrain-bound only; keep current
        this.updateEnemy(e, dt, now, blocked, oldSet);
      }

      // Cleanup dead enemies
      let aliveCount = 0;
      for (const e of Array.from(s.enemies.values())) {
        if (e.dead) {
          // ensure removed from tower sets
          if (e.blockedBy) { const t = s.towers.get(e.blockedBy); if (t) t.blockedIds.delete(e.id); }
          s.enemies.delete(e.id);
        } else aliveCount++;
      }
      // Cleanup telegraphs whose boss died? Keep ability effects even if boss dies (telegraph resolves)
      // Remove empty shield auras not needed.

      // Prep without enemies -> wave completion
      if (s.phase === 'wave' && !s.isDemo) {
        const allSpawned = s.allSpawned || this.isWaveAllSpawned();
        if (allSpawned && aliveCount === 0 && s.telegraphs.length === 0) {
          this.completeWave();
        }
      }
    }

    isWaveAllSpawned() {
      const s = this.state;
      if (s.isDemo) return false;
      if (!s.waveSpawns.length) return s.allSpawned;
      return s.waveSpawns.every((sp) => sp.spawned >= sp.group.count);
    }

    processWaveSpawns() {
      const s = this.state;
      if (!s.waveActive) return;
      for (const sp of s.waveSpawns) {
        if (sp.spawned >= sp.group.count) continue;
        let guard = 0;
        while (sp.spawned < sp.group.count && s.waveTime >= sp.nextT && guard++ < 24) {
          const gr = sp.group;
          this.spawnEnemy(gr.type, gr.entry, { boss: !!gr.boss });
          sp.spawned++;
          sp.nextT += (gr.gap || 0.7);
        }
      }
      if (s.waveSpawns.every((sp) => sp.spawned >= sp.group.count)) s.allSpawned = true;
    }

    processScenarioSpawns(now) {
      const s = this.state;
      if (!s.scenarioSpawns || !s.scenarioSpawns.length) return;
      while (s.scenarioSpawnIdx < s.scenarioSpawns.length && now >= s.scenarioSpawns[s.scenarioSpawnIdx].time) {
        const sp = s.scenarioSpawns[s.scenarioSpawnIdx++];
        if (sp.fn) sp.fn(this);
        else if (sp.type) this.spawnEnemy(sp.type, sp.entry, sp.opts || {});
      }
    }

    startWave() {
      const s = this.state;
      if (s.waveActive || s.phase !== 'prep') return false;
      const wave = s.mapDef.waves[s.waveIndex];
      if (!wave) return false;
      s.wave = wave; s.waveActive = true; s.phase = 'wave';
      s.waveTime = 0; s.allSpawned = false;
      s.waveSpawns = wave.groups.map((gr) => ({ group: gr, spawned: 0, nextT: gr.t }));
      s.accHold = 0;
      this.emit('waveStart', { waveIndex: s.waveIndex, wave: wave, title: wave.title });
      this.log('第 ' + (s.waveIndex + 1) + ' 波「' + wave.title + '」开始：' + (wave.note || ''), wave.boss ? 'danger' : 'warn');
      if (wave.floodPeak) this.log('警告：检测到三线洪峰，三个入口正在同时大量出兵！', 'danger');
      if (wave.boss) this.log('警告：检测到 Boss 级威胁信号！', 'danger');
      return true;
    }

    forceStartWave() {
      const s = this.state;
      if (s.phase !== 'prep') return false;
      s.prepTime = 0;
      return this.startWave();
    }

    completeWave() {
      const s = this.state, w = s.mapDef.waves[s.waveIndex];
      s.waveActive = false; s.stats.wavesCleared = Math.max(s.stats.wavesCleared, s.waveIndex + 1);
      const bonusC = 85 + s.waveIndex * 7;
      const bonusI = 10 + Math.floor(s.waveIndex / 3) * 2;
      this.addCompute(bonusC, 'wave'); this.addIntel(bonusI, 'wave');
      this.emit('waveClear', { waveIndex: s.waveIndex, bonusC: bonusC, bonusI: bonusI });
      this.log('第 ' + (s.waveIndex + 1) + ' 波清除：算力 +' + bonusC + '，情报 +' + bonusI + '。', 'good');
      if (s.waveIndex >= s.mapDef.waves.length - 1) {
        s.phase = 'won'; s.allSpawned = true;
        this.emit('battleEnd', { result: 'won', reason: 'waves' });
        if (!s.gameOverEmitted) { s.gameOverEmitted = true; this.log('全部波次已清除，汐域中枢保持完整。事件报告已生成。', 'good'); }
      } else {
        s.waveIndex++;
        s.phase = 'prep'; s.prepTime = 10; s.prepMax = 10; s.waveActive = false; s.allSpawned = false; s.waveSpawns = [];
        this.emit('prepStart', { nextWave: s.waveIndex, prepTime: s.prepTime });
        this.log('下一波将在 ' + Math.round(s.prepTime) + ' 秒后到达，可提前开始或调整布防。', 'sys');
      }
    }

    endBattle(win, reason) {
      const s = this.state;
      if (s.phase === 'won' || s.phase === 'lost') return;
      s.phase = win ? 'won' : 'lost'; s.waveActive = false;
      s.gameOverEmitted = true;
      this.emit('battleEnd', { result: win ? 'won' : 'lost', reason: reason || (win ? 'waves' : 'integrity') });
      if (!win) this.log('中枢完整度归零，自治域「汐域」失守。事件报告已生成。', 'danger');
    }

    /* ------------------------------------------------------------------ */
    /* 统计查询                                                            */
    /* ------------------------------------------------------------------ */
    getSelectedSummary() {
      const s = this.state;
      return {
        compute: s.resources.compute, intel: s.resources.intel, integrity: s.integrity,
        wave: s.waveIndex + 1, waves: s.mapDef.waves.length, phase: s.phase, waveActive: s.waveActive,
        prepTime: s.prepTime, simTime: s.simTime
      };
    }

    getWaveTypeCounts(wave) { return C.buildForecast(wave); }

    getNextWave() { return this.state.mapDef.waves[this.state.waveIndex]; }

    countEnemiesByKind() {
      const out = {};
      for (const e of this.state.enemies.values()) if (!e.dead) out[e.kind] = (out[e.kind] || 0) + 1;
      return out;
    }

    getActiveBoss() {
      for (const e of this.state.enemies.values()) if (!e.dead && e.boss) return e;
      return null;
    }

    getStatsForReport() {
      const s = this.state;
      return {
        mapName: s.mapDef.name, network: s.mapDef.network, result: s.phase === 'won' ? 'won' : 'lost',
        integrity: Math.round(s.integrity), maxIntegrity: s.maxIntegrity, wavesCleared: s.stats.wavesCleared, totalWaves: s.mapDef.waves.length,
        time: s.stats.playTime, kills: s.stats.killsTotal, killsByType: Object.assign({}, s.stats.killsByType),
        leaks: s.stats.leaks, towersBuilt: s.stats.towersBuilt, towersLost: s.stats.towersLost, towersSold: s.stats.towersSold,
        upgrades: s.stats.upgrades, skillsUsed: s.stats.skillsUsed, itemsUsed: s.stats.itemsUsed, reroutes: s.stats.reroutes,
        computeEarned: s.stats.computeEarned, intelEarned: s.stats.intelEarned, damageDealt: Math.round(s.stats.damageDealt),
        damageTaken: Math.round(s.stats.damageTaken), shieldAbsorbed: Math.round(s.stats.shieldAbsorbed),
        bossKills: s.stats.bossKills, clones: s.stats.clones, payloads: s.stats.payloads,
        computeLeft: s.resources.compute, intelLeft: s.resources.intel
      };
    }
  }

  CG.GameEngine = GameEngine;
  CG.engineUtil = { cellKey: cellKey, parseKey: parseKey, DIRS: DIRS, WALKABLE: WALKABLE, makeRng: makeRng, hashKey: hashKey };
})(typeof window !== 'undefined' ? window : globalThis);
