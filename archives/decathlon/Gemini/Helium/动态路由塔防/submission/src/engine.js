// Headless deterministic simulation engine for 《网络安全攻防战》
import {
  TILE_SIZE,
  LEGACY_SPEED_MULT,
  REISOLATE_COOLDOWN,
  SELL_REFUND_RATE,
  TOWER_DEFS,
  ITEM_DEFS,
  ENEMY_DEFS,
  BOSS_DEFS,
} from './constants.js';
import { GAME_MAPS } from './maps.js';
import {
  keyOf,
  isWalkableTerrain,
  findPathFrom,
  findPathToTarget,
  computeAllEntryRoutes,
  validateConnectivity,
  routesEqual,
  getAdjacentWalkableTiles,
} from './pathfinding.js';
import { SeededRNG } from './rng.js';

export function tileToWorld(map, gx, gy) {
  return {
    x: (gx - (map.width - 1) / 2) * TILE_SIZE,
    z: (gy - (map.height - 1) / 2) * TILE_SIZE,
  };
}

export function worldToTile(map, wx, wz) {
  return {
    gx: Math.round(wx / TILE_SIZE + (map.width - 1) / 2),
    gy: Math.round(wz / TILE_SIZE + (map.height - 1) / 2),
  };
}

export function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export class GameEngine {
  constructor() {
    this.rng = new SeededRNG(20261218);
    this.mapId = 'intranet';
    this.map = GAME_MAPS.intranet;
    this.reset('intranet', 20261218);
  }

  reset(mapId = this.mapId, seed = 20261218) {
    this.rng.reset(seed);
    this.mapId = mapId;
    this.map = GAME_MAPS[mapId];
    this.simTime = 0;
    this.paused = false;
    this.speed = 1;
    this.status = 'playing'; // 'playing' | 'victory' | 'defeat'
    this.mode = 'normal';    // 'normal' | 'demo'

    this.compute = this.map.startCompute;
    this.intel = this.map.startIntel;
    this.coreHp = this.map.coreMaxHp;
    this.coreMaxHp = this.map.coreMaxHp;

    this.waveIndex = -1; // 0-based active/last wave index; -1 = prep before wave 1
    this.waveActive = false;
    this.nextWaveTimer = 10.0; // auto-start prep countdown (can call early!)
    this.spawnQueue = [];
    this.waveClearedCount = 0;

    this.nextId = 1;
    this.towers = [];
    this.enemies = [];
    this.projectiles = [];
    this.tempLinks = []; // { id, kind: 'downgrade'|'blackhole'|'lock', tiles: [key], cx, cy, radius, timer, maxTimer }
    this.telegraphs = []; // { id, kind, tx, ty, x, z, fromX, fromZ, timer, maxTimer, sourceId, payload }
    this.isolators = [];  // Emergency isolators seated on switch nodes

    // Node states keyed by "x,y"
    this.nodeStates = new Map();
    for (const n of this.map.nodes) {
      this.nodeStates.set(keyOf(n.x, n.y), {
        id: n.id,
        name: n.name,
        x: n.x,
        y: n.y,
        isolated: false,
        sourceType: null, // 'tower' | 'isolator'
        sourceId: null,
        cooldown: 0,
        intelTimer: 0,
      });
    }

    this.itemCooldowns = {
      isolator: 0,
      downgrade: 0,
      restore: 0,
    };

    // Route tracking
    this.entryRoutes = {};
    this.routeChangeFlash = {}; // entryId -> timer
    this.routeVersion = 0;

    // Telemetry & Event Report stats
    this.stats = {
      kills: 0,
      killsByType: {},
      towersBuilt: 0,
      towersLost: 0,
      nodesIsolated: 0,
      rerouteEvents: 0,
      damageToEnemies: 0,
      damageToTowers: 0,
      healingDone: 0,
      intelEarned: this.map.startIntel,
      computeEarned: this.map.startCompute,
      coreHits: 0,
      itemsUsed: 0,
      skillsUsed: 0,
      duration: 0,
    };

    this.seenEnemies = new Set(['worm']);
    this.events = []; // drained by renderer/audio/ui each frame
    this.recentLogs = [];

    this.recomputeRoutes(false);
    this.pushLog(`守护进程接入【${this.map.name}】，全部入口路由已收敛。`, 'info');
  }

  pushLog(text, level = 'info') {
    this.recentLogs.unshift({ text, level, time: this.simTime });
    if (this.recentLogs.length > 6) this.recentLogs.pop();
    this.events.push({ type: 'log', text, level });
  }

  emit(type, payload = {}) {
    this.events.push({ type, ...payload, simTime: this.simTime });
  }

  drainEvents() {
    const out = this.events;
    this.events = [];
    return out;
  }

  getDynamicRoutingState(extraBlockedKeys = []) {
    const blockedNodes = new Set();
    for (const [k, ns] of this.nodeStates) {
      if (ns.isolated) blockedNodes.add(k);
    }
    const blockedLinks = new Set();
    const downgradedLinks = new Set();
    for (const t of this.tempLinks) {
      if (t.kind === 'blackhole' || t.kind === 'lock') {
        for (const k of t.tiles) blockedLinks.add(k);
      } else if (t.kind === 'downgrade') {
        for (const k of t.tiles) downgradedLinks.add(k);
      }
    }
    const extraBlocked = new Set(extraBlockedKeys);
    return { blockedNodes, blockedLinks, downgradedLinks, extraBlocked };
  }

  getNodeAt(gx, gy) {
    return this.nodeStates.get(keyOf(gx, gy)) || null;
  }

  getTowerAt(gx, gy) {
    return this.towers.find((t) => !t.dead && t.gx === gx && t.gy === gy) || null;
  }

  getIsolatorAt(gx, gy) {
    return this.isolators.find((iso) => !iso.dead && iso.gx === gx && iso.gy === gy) || null;
  }

  getTileChar(gx, gy) {
    return this.map.grid[gy]?.[gx] ?? null;
  }

  isTileLegacy(gx, gy) {
    const ch = this.getTileChar(gx, gy);
    if (ch === 'O') return true;
    const k = keyOf(gx, gy);
    return this.tempLinks.some((t) => t.kind === 'downgrade' && t.tiles.includes(k));
  }

  isTileLinkBlocked(gx, gy) {
    const k = keyOf(gx, gy);
    return this.tempLinks.some((t) => (t.kind === 'blackhole' || t.kind === 'lock') && t.tiles.includes(k));
  }

  recomputeRoutes(announce = true) {
    const dyn = this.getDynamicRoutingState();
    const nextRoutes = computeAllEntryRoutes(this.map, dyn);
    const changedEntries = [];
    for (const entry of this.map.entries) {
      const oldR = this.entryRoutes[entry.id];
      const newR = nextRoutes[entry.id];
      if (!routesEqual(oldR, newR)) {
        changedEntries.push(entry.id);
        this.routeChangeFlash[entry.id] = 3.2;
      }
    }
    this.entryRoutes = nextRoutes;
    this.routeVersion++;

    // Reroute every living ground enemy smoothly from its current tile
    for (const e of this.enemies) {
      if (e.dead || e.flying) continue;
      const curGx = Math.max(0, Math.min(this.map.width - 1, Math.round(e.gx)));
      const curGy = Math.max(0, Math.min(this.map.height - 1, Math.round(e.gy)));
      const newPathRes = findPathFrom(this.map, curGx, curGy, dyn);
      if (newPathRes && newPathRes.path.length > 0) {
        // Keep current world position, aim smoothly at the next waypoint on the new route
        e.path = newPathRes.path;
        e.pathIndex = newPathRes.path.length > 1 ? 1 : 0;
        e.exitId = newPathRes.exitId;
        if (announce && changedEntries.length > 0) {
          e.rerouteFlash = 1.4;
        }
      }
      // Reset flooder node-detour if its target node is no longer isolated
      if (e.detourNodeKey) {
        const ns = this.nodeStates.get(e.detourNodeKey);
        if (!ns || !ns.isolated) {
          e.detourNodeKey = null;
          e.detourPath = null;
          e.attackingNode = false;
        }
      }
    }

    if (announce && changedEntries.length > 0) {
      this.stats.rerouteEvents++;
      const labels = changedEntries.map((id) => `入口${id}`).join('、');
      this.emit('reroute', { changedEntries, routes: this.entryRoutes });
      this.pushLog(`路由重新收敛：${labels} 流量已切换至新路径。`, 'route');
    }
  }

  // Preview placing a tower or isolator on (gx, gy)
  previewPlacement(kind, gx, gy, isItem = false) {
    const ch = this.getTileChar(gx, gy);
    if (!ch) return { ok: false, reason: '超出网格边界', blockedEntries: [], blockedEnemies: [], previewRoutes: null, changedEntries: [] };

    const dyn = this.getDynamicRoutingState();

    if (isItem) {
      const def = ITEM_DEFS[kind];
      if (!def) return { ok: false, reason: '未知道具' };
      if ((this.itemCooldowns[kind] || 0) > 0) {
        return { ok: false, reason: `冷却中 (${this.itemCooldowns[kind].toFixed(1)}s)` };
      }
      if (def.costType === 'intel' && this.intel < def.cost) return { ok: false, reason: `情报不足 (需要 ${def.cost})` };
      if (def.costType === 'compute' && this.compute < def.cost) return { ok: false, reason: `算力不足 (需要 ${def.cost})` };

      if (kind === 'isolator') {
        const ns = this.getNodeAt(gx, gy);
        if (!ns) return { ok: false, reason: '只能投放在直通交换节点' };
        if (ns.isolated) return { ok: false, reason: '该节点已被隔离' };
        if (ns.cooldown > 0) return { ok: false, reason: `节点刚恢复直通，冷却中 (${ns.cooldown.toFixed(1)}s)` };
        const check = validateConnectivity(this.map, dyn, [keyOf(gx, gy)], this.enemies.filter((e) => !e.dead && !e.flying));
        if (!check.ok) {
          return {
            ok: false,
            reason: `无法隔离：将封死 ${this.formatSealedTargets(check)}`,
            blockedEntries: check.blockedEntries,
            blockedEnemies: check.blockedEnemies,
          };
        }
        const changedEntries = this.diffRoutes(this.entryRoutes, check.routes);
        return { ok: true, previewRoutes: check.routes, changedEntries, radius: 1.2 };
      }

      if (kind === 'downgrade') {
        if (!isWalkableTerrain(ch) || ch === 'A' || ch === 'B' || ch === 'C' || ch === 'E' || ch === 'x' || ch === 'y') {
          return { ok: false, reason: '只能投放在链路区域' };
        }
        const tiles = this.collectRadiusLinkTiles(gx, gy, def.radius);
        const testDowngraded = new Set(dyn.downgradedLinks);
        for (const tk of tiles) testDowngraded.add(tk);
        const previewRoutes = computeAllEntryRoutes(this.map, { ...dyn, downgradedLinks: testDowngraded });
        const changedEntries = this.diffRoutes(this.entryRoutes, previewRoutes);
        return { ok: true, previewRoutes, changedEntries, tiles, radius: def.radius };
      }

      if (kind === 'restore') {
        const tower = this.getTowerAt(gx, gy);
        if (!tower) return { ok: false, reason: '请点选一座己方设备' };
        if (tower.hp >= tower.maxHp && tower.encryptTimer <= 0) return { ok: false, reason: '设备完好且未加密' };
        return { ok: true, targetTower: tower };
      }
    }

    // Tower placement
    const def = TOWER_DEFS[kind];
    if (!def) return { ok: false, reason: '未知设备' };
    if (this.compute < def.cost) return { ok: false, reason: `算力不足 (需要 ${def.cost})` };
    if (this.getTowerAt(gx, gy) || this.getIsolatorAt(gx, gy)) return { ok: false, reason: '此位置已有设备' };
    if (this.isTileLinkBlocked(gx, gy)) return { ok: false, reason: '该路段当前已被锁死' };

    const isNode = ch === 'N';
    const isLink = ch === 'L' || ch === 'O';
    const isPlatform = ch === 'P';

    if (def.placement === 'platform' && !isPlatform) return { ok: false, reason: '只能部署在设备平台' };
    if (def.placement === 'link' && !isLink) return { ok: false, reason: '只能部署在普通/旧链路' };
    if (def.placement === 'node' && !isNode) return { ok: false, reason: '只能部署在交换节点' };
    if (def.placement === 'link_or_node' && !isLink && !isNode) return { ok: false, reason: '只能部署在链路或交换节点' };

    if (isNode) {
      const ns = this.getNodeAt(gx, gy);
      if (ns.isolated) return { ok: false, reason: '该节点已被隔离' };
      if (ns.cooldown > 0) return { ok: false, reason: `重隔离冷却中 (${ns.cooldown.toFixed(1)}s)` };
      const intelCost = def.nodeIntelCost || 0;
      if (this.intel < intelCost) return { ok: false, reason: `情报不足 (隔离需 ${intelCost})` };

      const check = validateConnectivity(this.map, dyn, [keyOf(gx, gy)], this.enemies.filter((e) => !e.dead && !e.flying));
      if (!check.ok) {
        return {
          ok: false,
          reason: `无法隔离：将封死 ${this.formatSealedTargets(check)}`,
          blockedEntries: check.blockedEntries,
          blockedEnemies: check.blockedEnemies,
        };
      }
      const changedEntries = this.diffRoutes(this.entryRoutes, check.routes);
      return { ok: true, isNodeIsolate: true, intelCost, previewRoutes: check.routes, changedEntries };
    }

    return { ok: true, isNodeIsolate: false, intelCost: 0 };
  }

  formatSealedTargets(check) {
    const parts = [];
    for (const en of check.blockedEntries.slice(0, 2)) parts.push(`入口${en.id}(${en.name})`);
    const counts = new Map();
    for (const em of check.blockedEnemies) counts.set(em.name, (counts.get(em.name) || 0) + 1);
    for (const [name, cnt] of [...counts.entries()].slice(0, 2)) {
      parts.push(cnt > 1 ? `${name}×${cnt}` : name);
    }
    return parts.join('、') || '通道';
  }

  diffRoutes(oldR, newR) {
    const changed = [];
    for (const e of this.map.entries) {
      if (!routesEqual(oldR[e.id], newR[e.id])) changed.push(e.id);
    }
    return changed;
  }

  collectRadiusLinkTiles(cx, cy, radius) {
    const tiles = [];
    const r2 = radius * radius;
    for (let y = 0; y < this.map.height; y++) {
      for (let x = 0; x < this.map.width; x++) {
        const ch = this.map.grid[y][x];
        if (ch !== 'L' && ch !== 'O' && ch !== 'N') continue;
        const dx = x - cx;
        const dy = y - cy;
        if (dx * dx + dy * dy <= r2) tiles.push(keyOf(x, y));
      }
    }
    return tiles;
  }

  placeTower(kind, gx, gy, facingYaw = 0, free = false) {
    const prev = free ? { ok: true, isNodeIsolate: this.getTileChar(gx, gy) === 'N', intelCost: 0 } : this.previewPlacement(kind, gx, gy, false);
    if (!prev.ok) {
      this.emit('actionDenied', { reason: prev.reason, blockedEntries: prev.blockedEntries, blockedEnemies: prev.blockedEnemies, gx, gy });
      this.pushLog(prev.reason, 'warn');
      return null;
    }

    const def = TOWER_DEFS[kind];
    if (!free) {
      this.compute -= def.cost;
      if (prev.isNodeIsolate) this.intel -= prev.intelCost;
    }

    const wpos = tileToWorld(this.map, gx, gy);
    const tower = {
      id: `T${this.nextId++}`,
      kind,
      name: def.name,
      gx,
      gy,
      x: wpos.x,
      z: wpos.z,
      level: 1,
      branch: null,
      hp: def.maxHp,
      maxHp: def.maxHp,
      shield: 0,
      shieldTimer: 0,
      armor: def.armor || 0,
      dmg: def.dmg || 0,
      attackRate: def.attackRate || 0,
      attackCooldown: 0,
      range: prev.isNodeIsolate ? (def.nodeRange || def.range) : def.range,
      detectRadius: def.detectRadius || 0,
      healRate: def.healRate || 0,
      healTargets: def.healTargets || 0,
      blockCap: prev.isNodeIsolate ? 0 : (def.blockCap || 0),
      arcDeg: def.arcDeg || 360,
      facingYaw,
      onNode: !!prev.isNodeIsolate,
      spentCompute: def.cost,
      skillCd: 0,
      skillMaxCd: def.skill ? def.skill.cd : 0,
      encryptTimer: 0,
      hitFlash: 0,
      attackAnim: 0,
      healTargetsActive: [],
      blockedIds: [],
      dead: false,
      kills: 0,
      damageDealt: 0,
      suppressedTimer: 0,
    };

    this.towers.push(tower);
    this.stats.towersBuilt++;

    if (prev.isNodeIsolate) {
      const ns = this.nodeStates.get(keyOf(gx, gy));
      ns.isolated = true;
      ns.sourceType = 'tower';
      ns.sourceId = tower.id;
      ns.intelTimer = 0;
      this.stats.nodesIsolated++;
      this.emit('nodeIsolated', { gx, gy, x: wpos.x, z: wpos.z, nodeId: ns.id, name: ns.name, source: kind });
      this.pushLog(`交换节点【${ns.name}】已由${def.name}隔离，链路重新收敛。`, 'route');
      this.recomputeRoutes(true);
    } else {
      this.emit('towerPlaced', { tower });
      this.pushLog(`已部署 ${def.name} @ (${gx},${gy})。`, 'info');
    }

    return tower;
  }

  upgradeTower(towerId, branchId = null, free = false) {
    const tower = this.towers.find((t) => t.id === towerId && !t.dead);
    if (!tower || tower.level >= 2) return false;
    const def = TOWER_DEFS[tower.kind];

    if (def.branches) {
      const br = def.branches[branchId];
      if (!br) return false;
      if (!free) {
        if (this.compute < br.computeCost) {
          this.pushLog(`升级失败：算力不足 (需要 ${br.computeCost})`, 'warn');
          this.emit('actionDenied', { reason: `算力不足 (需要 ${br.computeCost})` });
          return false;
        }
        if (this.intel < br.intelCost) {
          this.pushLog(`升级失败：情报不足 (需要 ${br.intelCost})`, 'warn');
          this.emit('actionDenied', { reason: `情报不足 (需要 ${br.intelCost})` });
          return false;
        }
        this.compute -= br.computeCost;
        this.intel -= br.intelCost;
        tower.spentCompute += br.computeCost;
      }
      tower.level = 2;
      tower.branch = branchId;
      tower.maxHp = br.hp;
      tower.hp = br.hp;
      tower.range = br.range ?? tower.range;
      tower.dmg = br.dmg ?? tower.dmg;
      if (br.attackRate) tower.attackRate = br.attackRate;
      if (br.arcDeg) tower.arcDeg = br.arcDeg;
      if (br.skillCd) tower.skillMaxCd = br.skillCd;
      tower.blockCap = tower.onNode ? 0 : (def.lv2BlockCap || tower.blockCap);
      tower.name = `${def.name}·${br.name}`;
      this.emit('towerUpgraded', { tower, branch: branchId });
      this.pushLog(`${def.name} 已晋升为 2 级分支【${br.name}】。`, 'info');
      return true;
    }

    if (!free) {
      if (this.compute < def.upgradeCost) {
        this.pushLog(`升级失败：算力不足 (需要 ${def.upgradeCost})`, 'warn');
        this.emit('actionDenied', { reason: `算力不足 (需要 ${def.upgradeCost})` });
        return false;
      }
      this.compute -= def.upgradeCost;
      tower.spentCompute += def.upgradeCost;
    }
    tower.level = 2;
    const hpRatio = tower.hp / tower.maxHp;
    tower.maxHp = def.lv2Hp;
    tower.hp = Math.min(tower.maxHp, Math.round(tower.maxHp * Math.max(hpRatio, 0.85)));
    if (def.lv2Dmg !== undefined) tower.dmg = def.lv2Dmg;
    if (def.lv2Armor !== undefined) tower.armor = def.lv2Armor;
    if (def.lv2Range !== undefined) tower.range = def.lv2Range;
    if (def.lv2DetectRadius !== undefined) tower.detectRadius = def.lv2DetectRadius;
    if (def.lv2AttackRate !== undefined) tower.attackRate = def.lv2AttackRate;
    if (def.lv2HealRate !== undefined) tower.healRate = def.lv2HealRate;
    if (def.lv2HealTargets !== undefined) tower.healTargets = def.lv2HealTargets;
    if (!tower.onNode && def.lv2BlockCap !== undefined) tower.blockCap = def.lv2BlockCap;
    tower.name = `${def.name} Lv2`;
    this.emit('towerUpgraded', { tower, branch: null });
    this.pushLog(`${def.name} 已升级至 2 级。`, 'info');
    return true;
  }

  sellTower(towerId) {
    const tower = this.towers.find((t) => t.id === towerId && !t.dead);
    if (!tower) return false;
    const refund = Math.round(tower.spentCompute * SELL_REFUND_RATE);
    this.compute += refund;
    tower.dead = true;
    this.releaseBlockedByTower(tower);

    if (tower.onNode) {
      this.reopenNode(tower.gx, tower.gy, 'sold');
    }
    this.emit('towerSold', { tower, refund });
    this.pushLog(`已撤下 ${tower.name}，返还 ${refund} 算力。`, 'info');
    return true;
  }

  activateTowerSkill(towerId) {
    const tower = this.towers.find((t) => t.id === towerId && !t.dead);
    if (!tower) return false;
    const def = TOWER_DEFS[tower.kind];
    if (!def.skill) return false;
    if (tower.encryptTimer > 0) {
      this.emit('actionDenied', { reason: '设备已被加密，无法释放技能！' });
      this.pushLog(`${tower.name} 处于加密状态，技能被锁死。`, 'warn');
      return false;
    }
    if (tower.skillCd > 0) {
      this.emit('actionDenied', { reason: `技能冷却中 (${tower.skillCd.toFixed(1)}s)` });
      return false;
    }

    tower.skillCd = tower.skillMaxCd;
    this.stats.skillsUsed++;

    if (tower.kind === 'honeypot') {
      const rWorld = tower.range * TILE_SIZE;
      const caught = [];
      for (const e of this.enemies) {
        if (e.dead || e.flying) continue;
        const d = Math.hypot(e.x - tower.x, e.z - tower.z);
        if (d <= rWorld) {
          e.snaredTimer = Math.max(e.snaredTimer, def.skill.duration);
          e.attackCooldown = Math.max(e.attackCooldown, 1.2);
          if (tower.branch === 'trace') {
            e.vulnTimer = Math.max(e.vulnTimer, def.skill.duration + 2.0);
            e.traceOwner = tower.id;
          }
          caught.push(e);
        }
      }
      this.emit('skillCast', { skill: 'snare', tower, radius: rWorld, count: caught.length });
      this.pushLog(`${tower.name} 释放【诱捕】，锁定 ${caught.length} 个目标。`, 'skill');
      return true;
    }

    if (tower.kind === 'repair') {
      const rWorld = tower.range * TILE_SIZE;
      const shieldAmt = tower.level >= 2 ? def.skill.lv2Shield : def.skill.shield;
      const affected = [];
      for (const ally of this.towers) {
        if (ally.dead) continue;
        const d = Math.hypot(ally.x - tower.x, ally.z - tower.z);
        if (d <= rWorld + 0.15) {
          ally.shield = Math.max(ally.shield, shieldAmt);
          ally.shieldTimer = def.skill.duration;
          const hadEncrypt = ally.encryptTimer > 0;
          ally.encryptTimer = 0;
          affected.push({ id: ally.id, x: ally.x, z: ally.z, hadEncrypt });
        }
      }
      this.emit('skillCast', { skill: 'failover', tower, radius: rWorld, affected });
      this.pushLog(`${tower.name} 启动【冗余切换】：${affected.length} 座设备获得护盾并解除加密。`, 'skill');
      return true;
    }
    return false;
  }

  useItem(itemId, gx, gy, free = false) {
    const prev = free ? { ok: true, tiles: itemId === 'downgrade' ? this.collectRadiusLinkTiles(gx, gy, ITEM_DEFS.downgrade.radius) : undefined, targetTower: itemId === 'restore' ? this.getTowerAt(gx, gy) : undefined } : this.previewPlacement(itemId, gx, gy, true);
    if (!prev.ok) {
      this.emit('actionDenied', { reason: prev.reason, blockedEntries: prev.blockedEntries, blockedEnemies: prev.blockedEnemies, gx, gy });
      this.pushLog(prev.reason, 'warn');
      return false;
    }
    const def = ITEM_DEFS[itemId];
    if (!free) {
      if (def.costType === 'intel') this.intel -= def.cost;
      else this.compute -= def.cost;
      this.itemCooldowns[itemId] = def.cd;
    }
    this.stats.itemsUsed++;
    const wpos = tileToWorld(this.map, gx, gy);

    if (itemId === 'isolator') {
      const iso = {
        id: `ISO${this.nextId++}`,
        gx,
        gy,
        x: wpos.x,
        z: wpos.z,
        hp: def.hp,
        maxHp: def.hp,
        timer: def.duration,
        maxTimer: def.duration,
        hitFlash: 0,
        dead: false,
      };
      this.isolators.push(iso);
      const ns = this.nodeStates.get(keyOf(gx, gy));
      ns.isolated = true;
      ns.sourceType = 'isolator';
      ns.sourceId = iso.id;
      this.emit('itemUsed', { itemId, x: wpos.x, z: wpos.z, gx, gy });
      this.pushLog(`已在【${ns.name}】插入应急隔离器 (${def.duration}s)。`, 'route');
      this.recomputeRoutes(true);
      return true;
    }

    if (itemId === 'downgrade') {
      const tiles = prev.tiles || this.collectRadiusLinkTiles(gx, gy, def.radius);
      this.tempLinks.push({
        id: `TMP${this.nextId++}`,
        kind: 'downgrade',
        tiles,
        cx: gx,
        cy: gy,
        x: wpos.x,
        z: wpos.z,
        radius: def.radius,
        timer: def.duration,
        maxTimer: def.duration,
      });
      // Immediately reveal disguised enemies inside
      for (const e of this.enemies) {
        if (!e.dead && !e.flying && tiles.includes(keyOf(Math.round(e.gx), Math.round(e.gy)))) {
          this.revealEnemy(e, '协议降级');
        }
      }
      this.emit('itemUsed', { itemId, x: wpos.x, z: wpos.z, gx, gy, radius: def.radius, tiles });
      this.pushLog(`已在 (${gx},${gy}) 区域投放【协议降级】，链路减速并显形。`, 'route');
      this.recomputeRoutes(true);
      return true;
    }

    if (itemId === 'restore') {
      const tower = prev.targetTower || this.getTowerAt(gx, gy);
      if (!tower) return false;
      const heal = Math.round(tower.maxHp * def.healPct);
      const actual = Math.min(tower.maxHp - tower.hp, heal);
      tower.hp += actual;
      const cleared = tower.encryptTimer > 0;
      tower.encryptTimer = 0;
      this.stats.healingDone += actual;
      this.emit('itemUsed', { itemId, tower, heal: actual, cleared });
      this.pushLog(`【备份还原】恢复 ${tower.name} +${actual} 生命${cleared ? '并解除加密' : ''}。`, 'skill');
      return true;
    }
    return false;
  }

  reopenNode(gx, gy, reason = 'destroyed') {
    const k = keyOf(gx, gy);
    const ns = this.nodeStates.get(k);
    if (!ns || !ns.isolated) return;
    ns.isolated = false;
    ns.sourceType = null;
    ns.sourceId = null;
    ns.cooldown = REISOLATE_COOLDOWN;
    ns.intelTimer = 0;
    const wpos = tileToWorld(this.map, gx, gy);
    this.emit('nodeReopened', { gx, gy, x: wpos.x, z: wpos.z, nodeId: ns.id, name: ns.name, reason });
    const reasonText = reason === 'destroyed' ? '被攻破' : (reason === 'expired' ? '到期旁路' : '已撤下');
    this.pushLog(`节点【${ns.name}】${reasonText}，恢复旁路直通！`, reason === 'destroyed' ? 'warn' : 'route');
    this.recomputeRoutes(true);
  }

  releaseBlockedByTower(tower) {
    for (const id of tower.blockedIds) {
      const e = this.enemies.find((en) => en.id === id);
      if (e) e.blockedByTowerId = null;
    }
    tower.blockedIds = [];
  }

  startNextWave() {
    if (this.status !== 'playing' || this.waveActive) return false;
    const nextIdx = this.waveIndex + 1;
    if (nextIdx >= this.map.waves.length) return false;
    this.waveIndex = nextIdx;
    const wave = this.map.waves[nextIdx];
    this.waveActive = true;
    this.spawnQueue = [];
    for (const grp of wave.groups) {
      for (let i = 0; i < grp.count; i++) {
        this.spawnQueue.push({
          entryId: grp.entry,
          type: grp.type,
          timeLeft: grp.delay + i * grp.interval,
        });
      }
      if (grp.type !== 'wankui' && grp.type !== 'mirage' && grp.type !== 'zheying') {
        if (!this.seenEnemies.has(grp.type)) {
          this.seenEnemies.add(grp.type);
          const ed = ENEMY_DEFS[grp.type];
          this.emit('newEnemy', { enemyType: grp.type, name: ed.name, tag: ed.tag, summary: ed.summary });
          this.pushLog(`发现新威胁【${ed.name}】(${ed.tag})！`, 'warn');
        }
      }
    }
    this.spawnQueue.sort((a, b) => a.timeLeft - b.timeLeft);
    this.emit('waveStart', { waveNum: wave.num, totalWaves: this.map.totalWaves, title: wave.title, surge: !!wave.surge, boss: wave.boss || null });
    this.pushLog(`第 ${wave.num} 波【${wave.title}】入侵开始！`, wave.surge || wave.boss ? 'warn' : 'info');
    return true;
  }

  spawnEnemy(type, entryId, opts = {}) {
    const isBoss = !!BOSS_DEFS[type];
    const def = isBoss ? BOSS_DEFS[type] : ENEMY_DEFS[type];
    const entry = this.map.entries.find((e) => e.id === entryId) || this.map.entries[0];
    const gx = opts.gx !== undefined ? opts.gx : entry.x;
    const gy = opts.gy !== undefined ? opts.gy : entry.y;
    const wpos = opts.x !== undefined ? { x: opts.x, z: opts.z } : tileToWorld(this.map, gx, gy);

    // Subtle wave scaling so late waves feel genuinely tense
    const waveScale = isBoss ? 1.0 : 1 + Math.max(0, this.waveIndex) * 0.045;
    const maxHp = Math.round((opts.hp ?? def.hp) * (opts.noScale ? 1 : waveScale));

    let path = [];
    let exitId = this.map.exits[0].id;
    let flyTarget = null;
    if (def.flying) {
      // Pick closest exit or specified exit
      const ex = this.map.exits.reduce((best, cur) => {
        const bd = Math.hypot(best.x - gx, best.y - gy);
        const cd = Math.hypot(cur.x - gx, cur.y - gy);
        return cd < bd ? cur : best;
      }, this.map.exits[0]);
      exitId = ex.id;
      flyTarget = tileToWorld(this.map, ex.x, ex.y);
    } else {
      const dyn = this.getDynamicRoutingState();
      const pr = findPathFrom(this.map, Math.round(gx), Math.round(gy), dyn);
      if (pr) {
        path = pr.path;
        exitId = pr.exitId;
      }
    }

    const e = {
      id: `E${this.nextId++}`,
      type,
      name: def.name,
      isBoss,
      entryId: entry.id,
      exitId,
      gx,
      gy,
      x: wpos.x,
      z: wpos.z,
      facingYaw: 0,
      hp: maxHp,
      maxHp,
      shield: opts.shield || 0,
      maxShield: opts.shield || 0,
      speed: def.speed,
      blockCost: def.blockCost || 0,
      dmg: def.dmg || 0,
      nodeDmg: def.nodeDmg || def.dmg || 0,
      attackRate: def.attackRate || 0,
      attackRange: def.attackRange || 0,
      attackCooldown: 0.4,
      bounty: def.bounty || 10,
      intelBounty: def.intelBounty || 0,
      coreDmg: def.coreDmg || 1,
      flying: !!def.flying,
      disguised: !!def.disguised,
      revealed: !(def.disguised || type === 'zheying'),
      hasCloned: !!opts.hasCloned,
      visitedNodes: new Set(opts.visitedNodes || []),
      path,
      pathIndex: path.length > 1 ? 1 : 0,
      flyTarget,
      blockedByTowerId: null,
      detourNodeKey: null,
      detourPath: null,
      attackingNode: false,
      slowTimer: 0,
      slowFactor: 1.0,
      snaredTimer: 0,
      vulnTimer: 0,
      traceOwner: null,
      suppressedTimer: 0,
      shieldCooldown: isBoss ? 0 : 2.5,
      hitFlash: 0,
      attackAnim: 0,
      rerouteFlash: 0,
      walkPhase: this.rng.range(0, Math.PI * 2),
      dead: false,
      // Boss state
      bossPhase: 1,
      bossAbilityCd: isBoss ? 4.5 : 0,
      bossSpawnedThresholds: new Set(),
      armorPct: 0,
      age: 0,
      payloadFired: false,
    };

    this.enemies.push(e);
    this.emit('enemySpawn', { enemy: e });
    if (isBoss) this.emit('bossSpawn', { boss: e, x: wpos.x, z: wpos.z });
    return e;
  }

  revealEnemy(e, source = '检测') {
    if (e.revealed || e.dead) return;
    e.revealed = true;
    this.emit('enemyRevealed', { enemy: e, source });
    if (e.isBoss) {
      this.pushLog(`首领【${e.name}】已被${source}强制显形！`, 'skill');
    }
  }

  damageEnemy(e, rawDmg, sourceTower = null, opts = {}) {
    if (e.dead) return 0;
    let dmg = rawDmg;
    if (e.vulnTimer > 0) dmg *= 1.35;
    if (e.armorPct > 0) dmg *= 1 - e.armorPct;
    if (opts.bonusRevealed && e.revealed && (e.disguised || e.type === 'zheying')) dmg *= 1.35;
    dmg = Math.max(1, dmg);

    let absorbed = 0;
    if (e.shield > 0) {
      absorbed = Math.min(e.shield, dmg);
      e.shield -= absorbed;
      dmg -= absorbed;
    }
    const hpLost = Math.min(e.hp, dmg);
    e.hp -= hpLost;
    e.hitFlash = 0.16;
    const totalDealt = absorbed + hpLost;
    this.stats.damageToEnemies += totalDealt;
    if (sourceTower) sourceTower.damageDealt += totalDealt;

    this.emit('enemyHit', { enemy: e, dmg: totalDealt, shieldHit: absorbed > 0, x: e.x, z: e.z });

    if (e.hp <= 0) {
      this.killEnemy(e, sourceTower, opts);
    }
    return totalDealt;
  }

  killEnemy(e, sourceTower = null, opts = {}) {
    if (e.dead) return;
    e.dead = true;
    this.stats.kills++;
    this.stats.killsByType[e.type] = (this.stats.killsByType[e.type] || 0) + 1;
    if (sourceTower) sourceTower.kills++;

    if (e.blockedByTowerId) {
      const bt = this.towers.find((t) => t.id === e.blockedByTowerId);
      if (bt) bt.blockedIds = bt.blockedIds.filter((id) => id !== e.id);
      e.blockedByTowerId = null;
    }

    // Trojan payload explosion if killed while still disguised!
    if (e.type === 'trojan' && !e.revealed && !e.payloadFired) {
      e.payloadFired = true;
      const def = ENEMY_DEFS.trojan;
      const rWorld = def.payloadRadius * TILE_SIZE;
      this.emit('trojanPayload', { x: e.x, z: e.z, radius: rWorld });
      this.pushLog('警告：未显形木马被击毁，恶意载荷炸伤附近设备！', 'warn');
      for (const t of this.towers) {
        if (!t.dead && Math.hypot(t.x - e.x, t.z - e.z) <= rWorld) {
          this.damageTower(t, def.payloadDmg, e, false);
        }
      }
    }

    const bounty = e.bounty || 10;
    this.compute += bounty;
    this.stats.computeEarned += bounty;
    let intelGain = e.intelBounty || 0;
    if (e.vulnTimer > 0 && e.traceOwner) {
      intelGain += 2;
    }
    if (intelGain > 0) {
      this.intel += intelGain;
      this.stats.intelEarned += intelGain;
    }
    this.emit('enemyKilled', { enemy: e, bounty, intelGain, x: e.x, z: e.z });
  }

  damageTower(t, rawDmg, attacker = null, applyEncrypt = false) {
    if (t.dead) return 0;
    let dmg = Math.max(1, rawDmg - (t.armor || 0));
    let absorbed = 0;
    if (t.shield > 0) {
      absorbed = Math.min(t.shield, dmg);
      t.shield -= absorbed;
      dmg -= absorbed;
    }
    const lost = Math.min(t.hp, dmg);
    t.hp -= lost;
    t.hitFlash = 0.22;
    this.stats.damageToTowers += absorbed + lost;

    // Mirror decoy honeypot reflects pulse damage
    if (t.kind === 'honeypot' && t.branch === 'mirror' && attacker && !attacker.dead) {
      const reflect = TOWER_DEFS.honeypot.branches.mirror.reflectDmg;
      this.damageEnemy(attacker, reflect, t);
    }

    if (applyEncrypt && !(TOWER_DEFS[t.kind].immuneEncrypt)) {
      t.encryptTimer = Math.max(t.encryptTimer, ENEMY_DEFS.ransomware.encryptDuration);
      this.emit('towerEncrypted', { tower: t });
    }

    this.emit('towerHit', {
      tower: t,
      dmg: absorbed + lost,
      shieldHit: absorbed > 0,
      fromX: attacker ? attacker.x : t.x,
      fromZ: attacker ? attacker.z : t.z,
      attackerType: attacker?.type || null,
    });

    if (t.hp <= 0) {
      t.dead = true;
      this.stats.towersLost++;
      this.releaseBlockedByTower(t);
      this.emit('towerDestroyed', { tower: t, x: t.x, z: t.z });
      this.pushLog(`警报：${t.name} 生命归零已被摧毁！`, 'warn');
      if (t.onNode) {
        this.reopenNode(t.gx, t.gy, 'destroyed');
      }
    }
    return absorbed + lost;
  }

  damageIsolator(iso, rawDmg, attacker = null) {
    if (iso.dead) return 0;
    const lost = Math.min(iso.hp, rawDmg);
    iso.hp -= lost;
    iso.hitFlash = 0.22;
    this.stats.damageToTowers += lost;
    this.emit('isolatorHit', {
      iso,
      dmg: lost,
      fromX: attacker ? attacker.x : iso.x,
      fromZ: attacker ? attacker.z : iso.z,
    });
    if (iso.hp <= 0) {
      iso.dead = true;
      this.emit('isolatorDestroyed', { iso, x: iso.x, z: iso.z });
      this.reopenNode(iso.gx, iso.gy, 'destroyed');
    }
    return lost;
  }

  // Triggered either naturally by Boss AI or directly by demo choreography
  triggerBossLockdown(boss, gx, gy, duration = 9.0, kind = 'lock', warnSeconds = 2.4) {
    const wpos = tileToWorld(this.map, gx, gy);
    this.telegraphs.push({
      id: `TEL${this.nextId++}`,
      kind,
      tx: gx,
      ty: gy,
      x: wpos.x,
      z: wpos.z,
      fromX: boss ? boss.x : wpos.x,
      fromZ: boss ? boss.z : wpos.z,
      timer: warnSeconds,
      maxTimer: warnSeconds,
      sourceId: boss?.id || null,
      duration,
    });
    this.emit('telegraph', { kind, gx, gy, x: wpos.x, z: wpos.z, warnSeconds });
    const label = kind === 'blackhole' ? '伪路由黑洞' : '运维环锁死';
    this.pushLog(`高危预警：检测到${label}锁定 (${gx},${gy})！`, 'warn');
  }

  triggerBossWaveShock(boss, targetGx, targetGy, warnSeconds = 2.2, dmg = 260) {
    const wpos = tileToWorld(this.map, targetGx, targetGy);
    this.telegraphs.push({
      id: `TEL${this.nextId++}`,
      kind: 'hongfeng',
      tx: targetGx,
      ty: targetGy,
      x: wpos.x,
      z: wpos.z,
      fromX: boss.x,
      fromZ: boss.z,
      timer: warnSeconds,
      maxTimer: warnSeconds,
      sourceId: boss.id,
      dmg,
    });
    this.emit('telegraph', { kind: 'hongfeng', gx: targetGx, gy: targetGy, x: wpos.x, z: wpos.z, warnSeconds });
    this.pushLog(`高危预警：万傀正在蓄力【洪峰】冲击节点 (${targetGx},${targetGy})！`, 'warn');
  }

  step(dt) {
    if (this.status !== 'playing' || dt <= 0) return;
    this.simTime += dt;
    this.stats.duration = this.simTime;

    // Passive compute income during combat waves (or gentle trickle before wave 1)
    const computeRate = this.waveActive ? 3.8 : (this.waveIndex >= 0 ? 2.5 : 0);
    if (computeRate > 0 && this.mode === 'normal') {
      const gain = computeRate * dt;
      this.compute += gain;
      this.stats.computeEarned += gain;
    }

    // Route change flashes & node cooldowns
    for (const k of Object.keys(this.routeChangeFlash)) {
      this.routeChangeFlash[k] -= dt;
      if (this.routeChangeFlash[k] <= 0) delete this.routeChangeFlash[k];
    }
    for (const ns of this.nodeStates.values()) {
      if (ns.cooldown > 0) ns.cooldown = Math.max(0, ns.cooldown - dt);
      // Active defense Intel trickle when a PLAYER-built isolated node is under pressure during a wave
      if (ns.isolated && ns.sourceType === 'tower' && (this.waveActive || this.mode === 'demo')) {
        const wpos = tileToWorld(this.map, ns.x, ns.y);
        const pressured = this.enemies.some((e) => !e.dead && !e.flying && Math.hypot(e.x - wpos.x, e.z - wpos.z) <= 3.8 * TILE_SIZE);
        if (pressured) {
          ns.intelTimer += dt;
          if (ns.intelTimer >= 4.2) {
            ns.intelTimer -= 4.2;
            this.intel += 1;
            this.stats.intelEarned += 1;
            this.emit('intelGain', { x: wpos.x, z: wpos.z, amount: 1 });
          }
        }
      }
    }

    // Item cooldowns
    for (const k of Object.keys(this.itemCooldowns)) {
      if (this.itemCooldowns[k] > 0) this.itemCooldowns[k] = Math.max(0, this.itemCooldowns[k] - dt);
    }

    // Temp links (downgrade, blackhole, lock)
    let routesNeedUpdate = false;
    for (let i = this.tempLinks.length - 1; i >= 0; i--) {
      const tl = this.tempLinks[i];
      tl.timer -= dt;
      if (tl.timer <= 0) {
        this.tempLinks.splice(i, 1);
        routesNeedUpdate = true;
        const label = tl.kind === 'downgrade' ? '协议降级结束' : (tl.kind === 'blackhole' ? '路由黑洞消散' : '锁死路段恢复');
        this.pushLog(`${label}，路由重新计算。`, 'route');
        this.emit('tempLinkEnded', { kind: tl.kind, x: tl.x, z: tl.z });
      }
    }
    if (routesNeedUpdate) this.recomputeRoutes(true);

    // Emergency isolators timers
    for (let i = this.isolators.length - 1; i >= 0; i--) {
      const iso = this.isolators[i];
      if (iso.dead) {
        this.isolators.splice(i, 1);
        continue;
      }
      if (iso.hitFlash > 0) iso.hitFlash = Math.max(0, iso.hitFlash - dt);
      iso.timer -= dt;
      if (iso.timer <= 0) {
        iso.dead = true;
        this.isolators.splice(i, 1);
        this.reopenNode(iso.gx, iso.gy, 'expired');
      }
    }

    // Wave management (disabled in demo mode unless demo calls spawnEnemy)
    if (this.mode === 'normal') {
      if (!this.waveActive) {
        if (this.waveIndex + 1 < this.map.waves.length) {
          this.nextWaveTimer -= dt;
          if (this.nextWaveTimer <= 0) {
            this.startNextWave();
          }
        }
      } else {
        for (let i = this.spawnQueue.length - 1; i >= 0; i--) {
          this.spawnQueue[i].timeLeft -= dt;
          if (this.spawnQueue[i].timeLeft <= 0) {
            const s = this.spawnQueue.splice(i, 1)[0];
            this.spawnEnemy(s.type, s.entryId);
          }
        }
        const living = this.enemies.some((e) => !e.dead);
        if (this.spawnQueue.length === 0 && !living) {
          const wave = this.map.waves[this.waveIndex];
          this.waveActive = false;
          this.waveClearedCount++;
          const intelGain = wave.intel || 8;
          this.intel += intelGain;
          this.stats.intelEarned += intelGain;
          this.emit('waveClear', { waveNum: wave.num, intelGain });
          this.pushLog(`第 ${wave.num} 波已击退，回收 ${intelGain} 情报。`, 'info');
          if (this.waveIndex + 1 >= this.map.waves.length) {
            this.status = 'victory';
            this.emit('gameOver', { victory: true });
            return;
          }
          this.nextWaveTimer = 9.0;
        }
      }
    }

    // Update Telegraphs
    this.updateTelegraphs(dt);

    // Update Towers
    this.updateTowers(dt);

    // Update Enemies & Bosses
    this.updateEnemies(dt);

    // Update Projectiles
    this.updateProjectiles(dt);

    // Cleanup dead entities
    this.enemies = this.enemies.filter((e) => !e.dead);
    this.towers = this.towers.filter((t) => !t.dead);
    this.isolators = this.isolators.filter((iso) => !iso.dead);

    if (this.coreHp <= 0 && this.mode === 'normal') {
      this.coreHp = 0;
      this.status = 'defeat';
      this.emit('gameOver', { victory: false });
    }
  }

  updateTelegraphs(dt) {
    for (let i = this.telegraphs.length - 1; i >= 0; i--) {
      const tel = this.telegraphs[i];
      tel.timer -= dt;
      if (tel.timer > 0) continue;
      this.telegraphs.splice(i, 1);

      if (tel.kind === 'hongfeng') {
        this.emit('bossShockImpact', { x: tel.x, z: tel.z, radius: TILE_SIZE * 1.45 });
        const t = this.getTowerAt(tel.tx, tel.ty);
        if (t) this.damageTower(t, tel.dmg, this.enemies.find((e) => e.id === tel.sourceId) || null, false);
        const iso = this.getIsolatorAt(tel.tx, tel.ty);
        if (iso) this.damageIsolator(iso, tel.dmg * 1.35, null);
        // Splash adjacent
        for (const ally of this.towers) {
          if (!ally.dead && ally !== t && Math.hypot(ally.x - tel.x, ally.z - tel.z) <= TILE_SIZE * 1.35) {
            this.damageTower(ally, Math.round(tel.dmg * 0.45), null, false);
          }
        }
      } else if (tel.kind === 'blackhole' || tel.kind === 'lock') {
        const k = keyOf(tel.tx, tel.ty);
        const dyn = this.getDynamicRoutingState();
        // Gently push any ground enemy standing directly inside the closing tile out to an adjacent walkable tile
        const occupants = this.enemies.filter((e) => !e.dead && !e.flying && Math.round(e.gx) === tel.tx && Math.round(e.gy) === tel.ty);
        const testState = { ...dyn, extraBlocked: new Set([k]) };
        const adjs = getAdjacentWalkableTiles(this.map, tel.tx, tel.ty, testState);
        const displaced = [];
        for (const occ of occupants) {
          if (adjs.length === 0) break;
          // Prefer tile with valid path to exit
          const exitTile = adjs.find((a) => !!findPathFrom(this.map, a.x, a.y, testState)) || adjs[0];
          const wp = tileToWorld(this.map, exitTile.x, exitTile.y);
          displaced.push({ e: occ, ogx: occ.gx, ogy: occ.gy, ox: occ.x, oz: occ.z });
          occ.gx = exitTile.x; occ.gy = exitTile.y; occ.x = wp.x; occ.z = wp.z;
        }
        const check = validateConnectivity(
          this.map,
          dyn,
          [k],
          this.enemies.filter((e) => !e.dead && !e.flying)
        );
        if (check.ok) {
          this.tempLinks.push({
            id: `TMP${this.nextId++}`,
            kind: tel.kind,
            tiles: [k],
            cx: tel.tx,
            cy: tel.ty,
            x: tel.x,
            z: tel.z,
            radius: 0.65,
            timer: tel.duration,
            maxTimer: tel.duration,
          });
          this.emit('bossRouteAlter', { kind: tel.kind, gx: tel.tx, gy: tel.ty, x: tel.x, z: tel.z });
          this.pushLog(
            tel.kind === 'blackhole' ? `蜃楼在 (${tel.tx},${tel.ty}) 制造了临时路由黑洞！` : `蛰影锁死了运维环 (${tel.tx},${tel.ty}) 路段！`,
            'warn'
          );
          this.recomputeRoutes(true);
        } else {
          // Restore positions if locking would still seal a route
          for (const d of displaced) {
            d.e.gx = d.ogx; d.e.gy = d.ogy; d.e.x = d.ox; d.e.z = d.oz;
          }
        }
      }
    }
  }

  getTargetableEnemiesInRange(tower, hitsAir, allowUnrevealed = false) {
    const rWorld = tower.range * TILE_SIZE;
    const halfArc = ((tower.arcDeg || 360) * 0.5) * (Math.PI / 180);
    const useCone = (tower.arcDeg || 360) < 355;

    const list = [];
    for (const e of this.enemies) {
      if (e.dead) continue;
      if (e.flying && !hitsAir) continue;
      if (!allowUnrevealed && !e.revealed) continue;
      const dx = e.x - tower.x;
      const dz = e.z - tower.z;
      const dist = Math.hypot(dx, dz);
      if (dist > rWorld) continue;
      if (useCone) {
        const ang = Math.atan2(dx, dz);
        if (Math.abs(angleDiff(ang, tower.facingYaw)) > halfArc) continue;
      }
      // Estimate exact remaining route distance to exit so towers prioritize enemies closest to exit!
      let rem;
      if (e.flying) {
        rem = Math.hypot((e.flyTarget?.x ?? e.x) - e.x, (e.flyTarget?.z ?? e.z) - e.z);
      } else if (e.path && e.path.length > 0) {
        const nextWp = e.path[Math.min(e.pathIndex, e.path.length - 1)];
        const nw = tileToWorld(this.map, nextWp.x, nextWp.y);
        rem = Math.hypot(nw.x - e.x, nw.z - e.z) + Math.max(0, e.path.length - 1 - e.pathIndex) * TILE_SIZE;
      } else {
        rem = Infinity;
      }
      list.push({ e, dist, rem });
    }
    list.sort((a, b) => a.rem - b.rem);
    return list;
  }

  updateTowers(dt) {
    for (const t of this.towers) {
      if (t.dead) continue;
      if (t.hitFlash > 0) t.hitFlash = Math.max(0, t.hitFlash - dt);
      if (t.attackAnim > 0) t.attackAnim = Math.max(0, t.attackAnim - dt);
      if (t.suppressedTimer > 0) t.suppressedTimer = Math.max(0, t.suppressedTimer - dt);
      if (t.shieldTimer > 0) {
        t.shieldTimer -= dt;
        if (t.shieldTimer <= 0) t.shield = 0;
      }

      // Keep passive blocking list accurate even while encrypted (§2.8.3: encryption never drops blocking!)
      if (t.blockCap > 0) {
        t.blockedIds = t.blockedIds.filter((id) => {
          const e = this.enemies.find((en) => en.id === id && !en.dead);
          return !!e;
        });
        let usedCap = t.blockedIds.reduce((sum, id) => {
          const e = this.enemies.find((en) => en.id === id);
          return sum + (e?.blockCost || 1);
        }, 0);

        for (const e of this.enemies) {
          if (e.dead || e.flying || e.blockedByTowerId || e.attackingNode) continue;
          if (usedCap + e.blockCost > t.blockCap) continue;
          const d = Math.hypot(e.x - t.x, e.z - t.z);
          if (d <= TILE_SIZE * 0.72) {
            e.blockedByTowerId = t.id;
            t.blockedIds.push(e.id);
            usedCap += e.blockCost;
            this.revealEnemy(e, '阻挡');
          }
        }
      }

      if (t.encryptTimer > 0) {
        t.encryptTimer = Math.max(0, t.encryptTimer - dt);
        t.healTargetsActive = [];
        continue;
      }
      if (t.skillCd > 0) t.skillCd = Math.max(0, t.skillCd - dt);

      if (t.attackCooldown > 0) t.attackCooldown -= dt;

      // Role behaviors
      if (t.kind === 'sandbox') {
        const detectR = t.detectRadius * TILE_SIZE;
        for (const e of this.enemies) {
          if (!e.dead && !e.revealed && Math.hypot(e.x - t.x, e.z - t.z) <= detectR) {
            this.revealEnemy(e, '沙箱检测');
          }
        }
        if (t.attackCooldown <= 0) {
          const targets = this.getTargetableEnemiesInRange(t, false, true);
          if (targets.length > 0) {
            t.attackCooldown = 1 / t.attackRate;
            t.attackAnim = 0.45;
            this.emit('sandboxPulse', { tower: t, radius: t.range * TILE_SIZE });
            for (const item of targets) {
              this.damageEnemy(item.e, t.dmg, t, { bonusRevealed: t.level >= 2 });
            }
          }
        }
      } else if (t.kind === 'repair') {
        const rWorld = t.range * TILE_SIZE;
        const damaged = this.towers
          .filter((a) => !a.dead && a.id !== t.id && a.hp < a.maxHp && Math.hypot(a.x - t.x, a.z - t.z) <= rWorld)
          .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp);
        const active = damaged.slice(0, t.healTargets || 1);
        t.healTargetsActive = active.map((a) => a.id);
        for (const ally of active) {
          const h = Math.min(ally.maxHp - ally.hp, t.healRate * dt);
          ally.hp += h;
          this.stats.healingDone += h;
        }
      } else if (t.kind === 'interceptor') {
        if (t.attackCooldown <= 0) {
          const targets = this.getTargetableEnemiesInRange(t, true, false);
          if (targets.length > 0) {
            const primary = targets[0].e;
            t.attackCooldown = 1 / t.attackRate;
            t.attackAnim = 0.25;
            const aimYaw = Math.atan2(primary.x - t.x, primary.z - t.z);
            t.currentAimYaw = aimYaw;

            if (t.branch === 'pierce') {
              // Straight line piercing shot hits up to 3 enemies (including unrevealed Trojans in the beam path!)
              const dirX = Math.sin(aimYaw);
              const dirZ = Math.cos(aimYaw);
              const beamLen = t.range * TILE_SIZE;
              const hits = [];
              for (const e of this.enemies) {
                if (e.dead) continue;
                const vx = e.x - t.x;
                const vz = e.z - t.z;
                const proj = vx * dirX + vz * dirZ;
                if (proj < 0 || proj > beamLen) continue;
                const perp = Math.abs(vx * -dirZ + vz * dirX);
                if (perp <= (e.flying ? 0.9 : 0.72) * TILE_SIZE * 0.65) {
                  hits.push({ e, proj });
                }
              }
              hits.sort((a, b) => a.proj - b.proj);
              const struck = hits.slice(0, TOWER_DEFS.interceptor.branches.pierce.pierceCount);
              for (const h of struck) this.damageEnemy(h.e, t.dmg, t);
              this.emit('pierceShot', {
                tower: t,
                x1: t.x,
                z1: t.z,
                x2: t.x + dirX * beamLen,
                z2: t.z + dirZ * beamLen,
                y1: 1.55,
                y2: primary.flying ? 2.25 : 0.6,
              });
            } else {
              const isSuppress = t.branch === 'suppress';
              this.projectiles.push({
                id: `P${this.nextId++}`,
                kind: isSuppress ? 'suppress' : 'rail',
                x: t.x,
                y: 1.55,
                z: t.z,
                targetId: primary.id,
                targetTowerId: null,
                speed: isSuppress ? 20 : 26,
                dmg: t.dmg,
                sourceTower: t,
                slowFactor: isSuppress ? TOWER_DEFS.interceptor.branches.suppress.slowFactor : 1,
                slowDuration: isSuppress ? TOWER_DEFS.interceptor.branches.suppress.slowDuration : 0,
              });
              this.emit('towerFire', { tower: t, target: primary, kind: isSuppress ? 'suppress' : 'rail' });
            }
          }
        }
      } else if ((t.kind === 'firewall' || t.kind === 'honeypot') && t.dmg > 0) {
        if (t.attackCooldown <= 0) {
          const targets = [];
          if (t.blockedIds.length > 0) {
            const first = this.enemies.find((e) => e.id === t.blockedIds[0] && !e.dead);
            if (first) targets.push(first);
          }
          const maxHits = t.kind === 'firewall' && t.onNode ? 2 : 1;
          if (targets.length < maxHits) {
            const list = this.getTargetableEnemiesInRange(t, false, true);
            for (const item of list) {
              if (targets.length >= maxHits) break;
              if (!targets.includes(item.e)) targets.push(item.e);
            }
          }
          if (targets.length > 0) {
            t.attackCooldown = 1 / t.attackRate;
            t.attackAnim = 0.25;
            for (const target of targets) {
              this.revealEnemy(target, '近战交火');
              this.damageEnemy(target, t.dmg, t);
              this.emit('meleeArc', { tower: t, target });
            }
          }
        }
      }
    }
  }

  updateEnemies(dt) {
    for (const e of this.enemies) {
      if (e.dead) continue;
      e.age += dt;
      if (e.hitFlash > 0) e.hitFlash = Math.max(0, e.hitFlash - dt);
      if (e.attackAnim > 0) e.attackAnim = Math.max(0, e.attackAnim - dt);
      if (e.rerouteFlash > 0) e.rerouteFlash = Math.max(0, e.rerouteFlash - dt);
      if (e.slowTimer > 0) {
        e.slowTimer -= dt;
        if (e.slowTimer <= 0) e.slowFactor = 1.0;
      }
      if (e.snaredTimer > 0) e.snaredTimer = Math.max(0, e.snaredTimer - dt);
      if (e.vulnTimer > 0) e.vulnTimer = Math.max(0, e.vulnTimer - dt);
      if (e.suppressedTimer > 0) e.suppressedTimer = Math.max(0, e.suppressedTimer - dt);

      const gx = Math.max(0, Math.min(this.map.width - 1, Math.round(e.gx)));
      const gy = Math.max(0, Math.min(this.map.height - 1, Math.round(e.gy)));

      // Legacy tile effect (ground only)
      const onLegacy = !e.flying && this.isTileLegacy(gx, gy);
      if (onLegacy && !e.revealed) {
        this.revealEnemy(e, '旧链路');
      }

      // Worm cloning on first pass through an open switch node
      if (e.type === 'worm' && !e.hasCloned && !e.flying) {
        const ch = this.getTileChar(gx, gy);
        const nk = keyOf(gx, gy);
        if (ch === 'N' && !this.nodeStates.get(nk)?.isolated && !e.visitedNodes.has(nk)) {
          e.visitedNodes.add(nk);
          e.hasCloned = true;
          const offX = this.rng.range(-0.4, 0.4);
          const offZ = this.rng.range(-0.4, 0.4);
          this.spawnEnemy('worm', e.entryId, {
            gx: e.gx,
            gy: e.gy,
            x: e.x + offX,
            z: e.z + offZ,
            hp: Math.round(ENEMY_DEFS.worm.hp * 0.85),
            hasCloned: true,
            visitedNodes: [nk],
          });
          this.emit('wormClone', { x: e.x, z: e.z });
        }
      }

      // Packer periodic shielding
      if (e.type === 'packer') {
        e.shieldCooldown -= dt;
        if (e.shieldCooldown <= 0) {
          e.shieldCooldown = ENEMY_DEFS.packer.shieldInterval;
          const rWorld = ENEMY_DEFS.packer.shieldRadius * TILE_SIZE;
          const allies = this.enemies
            .filter((o) => !o.dead && !o.flying && o.id !== e.id && Math.hypot(o.x - e.x, o.z - e.z) <= rWorld)
            .sort((a, b) => a.shield - b.shield)
            .slice(0, 3);
          for (const al of allies) {
            al.shield = Math.max(al.shield, ENEMY_DEFS.packer.shieldAmount);
            al.maxShield = Math.max(al.maxShield, al.shield);
          }
          if (allies.length > 0) {
            this.emit('packerShield', { packer: e, targets: allies.map((a) => ({ id: a.id, x: a.x, z: a.z })) });
          }
        }
      }

      // Ransomware ranged attack & encrypt (moves while shooting, prioritizes Honeypot!)
      if (e.type === 'ransomware') {
        e.attackCooldown -= dt * (e.suppressedTimer > 0 ? 0.55 : 1.0);
        if (e.attackCooldown <= 0 && e.snaredTimer <= 0) {
          const rWorld = e.attackRange * TILE_SIZE;
          const inRange = this.towers.filter((t) => !t.dead && Math.hypot(t.x - e.x, t.z - e.z) <= rWorld);
          if (inRange.length > 0) {
            inRange.sort((a, b) => {
              const ap = a.kind === 'honeypot' ? 0 : 1;
              const bp = b.kind === 'honeypot' ? 0 : 1;
              if (ap !== bp) return ap - bp;
              return Math.hypot(a.x - e.x, a.z - e.z) - Math.hypot(b.x - e.x, b.z - e.z);
            });
            const tgt = inRange[0];
            e.attackCooldown = 1 / e.attackRate;
            e.attackAnim = 0.35;
            this.projectiles.push({
              id: `P${this.nextId++}`,
              kind: 'encrypt',
              x: e.x,
              y: 1.0,
              z: e.z,
              targetId: null,
              targetTowerId: tgt.id,
              speed: 12.5,
              dmg: e.dmg,
              sourceEnemy: e,
              applyEncrypt: true,
            });
            this.emit('ransomwareFire', { enemy: e, tower: tgt });
          }
        }
      }

      // Boss AI (only triggers automatic behaviors in normal mode or when not overridden)
      if (e.isBoss) {
        this.updateBossBehavior(e, dt);
      }

      // If blocked by a tower -> melee fight blocker!
      if (e.blockedByTowerId) {
        const bt = this.towers.find((t) => t.id === e.blockedByTowerId && !t.dead);
        if (!bt) {
          e.blockedByTowerId = null;
        } else {
          e.facingYaw = Math.atan2(bt.x - e.x, bt.z - e.z);
          if (e.snaredTimer <= 0 && e.dmg > 0) {
            e.attackCooldown -= dt;
            if (e.attackCooldown <= 0) {
              e.attackCooldown = 1 / Math.max(0.2, e.attackRate);
              e.attackAnim = 0.35;
              this.damageTower(bt, e.dmg, e, false);
              this.emit('enemyMeleeBite', { enemy: e, tower: bt });
            }
          }
          continue;
        }
      }

      // Honeypot lure pull: nearby ground enemies that attack towers get drawn toward Honeypot!
      if (!e.flying && !e.blockedByTowerId && e.dmg > 0 && !e.attackingNode && e.snaredTimer <= 0 && !e.detourNodeKey) {
        let bestHpTower = null;
        let bestD = Infinity;
        for (const t of this.towers) {
          if (t.dead || t.kind !== 'honeypot' || t.encryptTimer > 0) continue;
          const used = t.blockedIds.reduce((s, id) => s + (this.enemies.find((en) => en.id === id)?.blockCost || 1), 0);
          if (used + e.blockCost > t.blockCap) continue;
          const d = Math.hypot(t.x - e.x, t.z - e.z);
          if (d <= t.range * TILE_SIZE * 0.92 && d < bestD) {
            bestD = d;
            bestHpTower = t;
          }
        }
        if (bestHpTower) {
          e.luredByTowerId = bestHpTower.id;
          if (bestD > TILE_SIZE * 0.55) {
            const spd = e.speed * TILE_SIZE * 1.05 * (onLegacy ? LEGACY_SPEED_MULT : 1) * (e.slowTimer > 0 ? e.slowFactor : 1);
            const dx = bestHpTower.x - e.x;
            const dz = bestHpTower.z - e.z;
            e.x += (dx / bestD) * spd * dt;
            e.z += (dz / bestD) * spd * dt;
            e.gx = e.x / TILE_SIZE + (this.map.width - 1) / 2;
            e.gy = e.z / TILE_SIZE + (this.map.height - 1) / 2;
            e.facingYaw = Math.atan2(dx, dz);
            e.walkPhase += dt * spd * 2.2;
            continue;
          }
        } else {
          e.luredByTowerId = null;
        }
      } else {
        e.luredByTowerId = null;
      }

      // Flooder seeks nearby isolated Switch Node to breach it!
      if (e.type === 'flooder' && !e.snaredTimer) {
        if (!e.detourNodeKey) {
          let bestNs = null;
          let bestD = 4.2;
          for (const [nk, ns] of this.nodeStates) {
            if (!ns.isolated) continue;
            const d = Math.hypot(ns.x - e.gx, ns.y - e.gy);
            if (d < bestD) {
              bestD = d;
              bestNs = ns;
            }
          }
          if (bestNs) {
            const dyn = this.getDynamicRoutingState();
            const adjs = getAdjacentWalkableTiles(this.map, bestNs.x, bestNs.y, dyn);
            if (adjs.length > 0) {
              adjs.sort((a, b) => Math.hypot(a.x - e.gx, a.y - e.gy) - Math.hypot(b.x - e.gx, b.y - e.gy));
              const dPath = findPathToTarget(this.map, gx, gy, adjs[0].x, adjs[0].y, dyn);
              if (dPath && dPath.length <= 6) {
                e.detourNodeKey = keyOf(bestNs.x, bestNs.y);
                e.detourPath = dPath;
                e.detourIndex = dPath.length > 1 ? 1 : 0;
              }
            }
          }
        }

        if (e.detourNodeKey) {
          const ns = this.nodeStates.get(e.detourNodeKey);
          if (!ns || !ns.isolated) {
            e.detourNodeKey = null;
            e.detourPath = null;
            e.attackingNode = false;
            this.recomputeRoutes(false);
          } else {
            const npos = tileToWorld(this.map, ns.x, ns.y);
            const distToNode = Math.hypot(npos.x - e.x, npos.z - e.z);
            if (distToNode <= TILE_SIZE * 1.18) {
              e.attackingNode = true;
              e.facingYaw = Math.atan2(npos.x - e.x, npos.z - e.z);
              e.attackCooldown -= dt;
              if (e.attackCooldown <= 0) {
                e.attackCooldown = 1 / e.attackRate;
                e.attackAnim = 0.45;
                const nt = this.getTowerAt(ns.x, ns.y);
                const iso = this.getIsolatorAt(ns.x, ns.y);
                if (nt) this.damageTower(nt, e.nodeDmg, e, false);
                else if (iso) this.damageIsolator(iso, e.nodeDmg, e);
                this.emit('flooderRam', { x: e.x, z: e.z, tx: npos.x, tz: npos.z });
              }
              continue;
            }
          }
        }
      }

      if (e.snaredTimer > 0) continue;

      // Speed calculation
      let effSpeed = e.speed * TILE_SIZE;
      if (onLegacy) effSpeed *= LEGACY_SPEED_MULT;
      if (e.slowTimer > 0) effSpeed *= e.slowFactor;
      e.walkPhase += dt * (effSpeed * 2.2);

      // Movement
      if (e.flying && e.flyTarget) {
        const dx = e.flyTarget.x - e.x;
        const dz = e.flyTarget.z - e.z;
        const dist = Math.hypot(dx, dz);
        if (dist <= effSpeed * dt + 0.15) {
          this.reachExit(e);
        } else {
          e.x += (dx / dist) * effSpeed * dt;
          e.z += (dz / dist) * effSpeed * dt;
          e.gx = e.x / TILE_SIZE + (this.map.width - 1) / 2;
          e.gy = e.z / TILE_SIZE + (this.map.height - 1) / 2;
          e.facingYaw = Math.atan2(dx, dz);
        }
        continue;
      }

      // Ground movement along either detourPath or main path
      const activePath = e.detourPath || e.path;
      let idx = e.detourPath ? e.detourIndex : e.pathIndex;
      if (!activePath || activePath.length === 0) continue;

      const wp = activePath[Math.min(idx, activePath.length - 1)];
      const wpWorld = tileToWorld(this.map, wp.x, wp.y);
      const dx = wpWorld.x - e.x;
      const dz = wpWorld.z - e.z;
      const dist = Math.hypot(dx, dz);
      const stepDist = effSpeed * dt;

      if (dist > 0.001) {
        const desiredYaw = Math.atan2(dx, dz);
        e.facingYaw += angleDiff(desiredYaw, e.facingYaw) * Math.min(1, dt * 10);
      }

      if (dist <= stepDist) {
        e.x = wpWorld.x;
        e.z = wpWorld.z;
        e.gx = wp.x;
        e.gy = wp.y;
        idx++;
        if (e.detourPath) {
          e.detourIndex = idx;
          if (idx >= e.detourPath.length) {
            e.detourIndex = e.detourPath.length - 1;
          }
        } else {
          e.pathIndex = idx;
          if (idx >= activePath.length) {
            this.reachExit(e);
          }
        }
      } else {
        e.x += (dx / dist) * stepDist;
        e.z += (dz / dist) * stepDist;
        e.gx = e.x / TILE_SIZE + (this.map.width - 1) / 2;
        e.gy = e.z / TILE_SIZE + (this.map.height - 1) / 2;
      }
    }
  }

  updateBossBehavior(boss, dt) {
    const pct = boss.hp / boss.maxHp;

    if (boss.type === 'wankui') {
      if (pct <= 0.6 && !boss.bossSpawnedThresholds.has(60)) {
        boss.bossSpawnedThresholds.add(60);
        boss.bossPhase = 2;
        this.emit('bossPhase', { boss, phase: 2, label: '蜂群分裂' });
        this.pushLog('万傀进入第 2 阶段：装甲裂开，释放蠕虫群！', 'warn');
        for (let i = 0; i < 4; i++) {
          this.spawnEnemy('worm', boss.entryId, { gx: boss.gx, gy: boss.gy, x: boss.x + (i - 1.5) * 0.45, z: boss.z + 0.3, hasCloned: true });
        }
      }
      if (pct <= 0.3 && !boss.bossSpawnedThresholds.has(30)) {
        boss.bossSpawnedThresholds.add(30);
        boss.bossPhase = 3;
        this.emit('bossPhase', { boss, phase: 3, label: '狂潮过载' });
        this.pushLog('万傀生命危急，再次释放大批蠕虫！', 'warn');
        for (let i = 0; i < 5; i++) {
          this.spawnEnemy('worm', boss.entryId, { gx: boss.gx, gy: boss.gy, x: boss.x + (i - 2) * 0.4, z: boss.z - 0.3, hasCloned: true });
        }
      }
      boss.bossAbilityCd -= dt;
      if (boss.bossAbilityCd <= 0 && this.mode === 'normal') {
        boss.bossAbilityCd = 9.5;
        const isoNode = Array.from(this.nodeStates.values()).find((n) => n.isolated);
        if (isoNode) {
          this.triggerBossWaveShock(boss, isoNode.x, isoNode.y, 2.2, 240);
        } else if (this.towers.length > 0) {
          const t = this.towers[0];
          this.triggerBossWaveShock(boss, t.gx, t.gy, 2.2, 160);
        }
      }
    } else if (boss.type === 'mirage') {
      if (pct <= 0.5 && !boss.bossSpawnedThresholds.has(50)) {
        boss.bossSpawnedThresholds.add(50);
        boss.bossPhase = 2;
        this.emit('bossPhase', { boss, phase: 2, label: '路由风暴' });
        this.pushLog('蜃楼发动【路由风暴】：削弱附近设备护盾！', 'warn');
        for (const t of this.towers) {
          if (!t.dead && Math.hypot(t.x - boss.x, t.z - boss.z) <= 5.5 * TILE_SIZE) {
            t.shield = Math.max(0, t.shield - 140);
            this.damageTower(t, 65, boss, false);
          }
        }
      }
      boss.bossAbilityCd -= dt;
      if (boss.bossAbilityCd <= 0 && this.mode === 'normal') {
        boss.bossAbilityCd = 11.5;
        const tile = this.pickNonSealingForwardLink(boss);
        if (tile) this.triggerBossLockdown(boss, tile.x, tile.y, 8.5, 'blackhole', 2.4);
      }
    } else if (boss.type === 'zheying') {
      if (pct <= 0.67 && boss.bossPhase === 1) {
        boss.bossPhase = 2;
        boss.revealed = true;
        boss.armorPct = 0.28;
        this.emit('bossPhase', { boss, phase: 2, label: '提权' });
        this.pushLog('蛰影切换至【提权】阶段：强化护甲并释放伪装木马！', 'warn');
        for (let i = 0; i < 3; i++) {
          this.spawnEnemy('trojan', boss.entryId, { gx: boss.gx, gy: boss.gy, x: boss.x + (i - 1) * 0.5, z: boss.z });
        }
      }
      if (pct <= 0.34 && boss.bossPhase < 3) {
        boss.bossPhase = 3;
        boss.armorPct = 0.35;
        this.emit('bossPhase', { boss, phase: 3, label: '破坏' });
        this.pushLog('蛰影进入【破坏】阶段：准备锁死前方运维环！', 'warn');
        if (this.mode === 'normal') {
          const tile = this.pickNonSealingForwardLink(boss);
          if (tile) this.triggerBossLockdown(boss, tile.x, tile.y, 9.5, 'lock', 2.5);
        }
      }
      boss.bossAbilityCd -= dt;
      if (boss.bossPhase === 3 && boss.bossAbilityCd <= 0 && this.mode === 'normal') {
        boss.bossAbilityCd = 12.0;
        const tile = this.pickNonSealingForwardLink(boss);
        if (tile) this.triggerBossLockdown(boss, tile.x, tile.y, 9.0, 'lock', 2.4);
      }
    }
  }

  pickNonSealingForwardLink(boss) {
    const dyn = this.getDynamicRoutingState();
    const candidates = boss.path.slice(boss.pathIndex + 1, boss.pathIndex + 7);
    const routeTiles = new Set();
    for (const r of Object.values(this.entryRoutes)) {
      if (r?.path) for (const pt of r.path) routeTiles.add(keyOf(pt.x, pt.y));
    }
    let fallback = null;
    for (const p of candidates) {
      const ch = this.getTileChar(p.x, p.y);
      if (ch !== 'L' && ch !== 'O') continue;
      if (this.getTowerAt(p.x, p.y)) continue;
      const check = validateConnectivity(this.map, dyn, [keyOf(p.x, p.y)], this.enemies.filter((e) => !e.dead && !e.flying));
      if (!check.ok) continue;
      if (routeTiles.has(keyOf(p.x, p.y))) return p;
      if (!fallback) fallback = p;
    }
    return fallback;
  }

  updateProjectiles(dt) {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      let tx = 0;
      let ty = 0.7;
      let tz = 0;
      let targetObj = null;

      if (p.targetId) {
        targetObj = this.enemies.find((e) => e.id === p.targetId && !e.dead);
        if (!targetObj) {
          this.projectiles.splice(i, 1);
          continue;
        }
        tx = targetObj.x;
        ty = targetObj.flying ? 2.25 : 0.7;
        tz = targetObj.z;
      } else if (p.targetTowerId) {
        targetObj = this.towers.find((t) => t.id === p.targetTowerId && !t.dead);
        if (!targetObj) {
          this.projectiles.splice(i, 1);
          continue;
        }
        tx = targetObj.x;
        ty = 1.0;
        tz = targetObj.z;
      }

      const dx = tx - p.x;
      const dy = ty - p.y;
      const dz = tz - p.z;
      const dist = Math.hypot(dx, dy, dz);
      const step = p.speed * dt;
      if (dist <= step + 0.15) {
        this.projectiles.splice(i, 1);
        if (p.targetId && targetObj) {
          if (p.kind === 'suppress') {
            targetObj.slowFactor = Math.min(targetObj.slowFactor, p.slowFactor);
            targetObj.slowTimer = Math.max(targetObj.slowTimer, p.slowDuration);
            targetObj.suppressedTimer = Math.max(targetObj.suppressedTimer, 2.5);
          }
          this.damageEnemy(targetObj, p.dmg, p.sourceTower);
          this.emit('projectileImpact', { kind: p.kind, x: tx, y: ty, z: tz });
        } else if (p.targetTowerId && targetObj) {
          this.damageTower(targetObj, p.dmg, p.sourceEnemy, !!p.applyEncrypt);
          this.emit('projectileImpact', { kind: p.kind, x: tx, y: ty, z: tz });
        }
      } else {
        p.x += (dx / dist) * step;
        p.y += (dy / dist) * step;
        p.z += (dz / dist) * step;
      }
    }
  }

  reachExit(e) {
    if (e.dead) return;
    e.dead = true;
    this.stats.coreHits++;
    if (this.mode === 'normal') {
      this.coreHp = Math.max(0, this.coreHp - e.coreDmg);
    } else {
      this.coreHp = Math.max(1, this.coreHp - e.coreDmg);
    }
    this.emit('coreHit', { enemy: e, dmg: e.coreDmg, exitId: e.exitId, x: e.x, z: e.z });
    this.pushLog(`突破警报：${e.name} 抵达出口 ${e.exitId}，中枢完整度 -${e.coreDmg}！`, 'warn');
  }
}
