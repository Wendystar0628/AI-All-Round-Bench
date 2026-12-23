// Deterministic battle simulation. No DOM or rendering dependencies: the view
// reads state and drains `events`. All lengths are in tile units, time in seconds.
import { RNG } from './rng.js';
import { ECON, TOWERS, ENEMIES, ITEMS } from './data.js';
import { parseMap, computeFlow, routeFrom, COST_LINK, COST_SLOW, DIRS } from './routing.js';

export const STEP = 1 / 60;
const SLOW_FACTOR = 0.56;
const BLOCKER_TYPES = new Set(['firewall', 'honeypot']);

export class Game {
  constructor(map, opts = {}) {
    this.map = map;
    this.grid = parseMap(map);
    this.rng = new RNG(opts.seed ?? 20250 + map.index);
    this.mode = opts.mode || 'play';
    this.time = 0;
    this.compute = map.start.compute;
    this.intel = map.start.intel;
    this.integrity = 20;
    this.maxIntegrity = 20;
    this.towers = [];
    this.enemies = [];
    this.shots = [];
    this.isolators = [];
    this.downgrades = [];
    this.holes = [];           // boss black holes / lockdowns
    this.pendingHoles = [];    // warned but not yet active
    this.nodeCd = new Map();
    this.itemCd = { isolator: 0, downgrade: 0, backup: 0 };
    this.events = [];
    this.waveIndex = 0;        // number of waves started
    this.totalWaves = map.waves.length;
    this.waveState = 'prep';
    this.countdown = 0;
    this.spawnQueue = [];
    this.over = null;          // 'victory' | 'defeat'
    this.nextId = 1;
    this.seen = new Set();
    this.lureTimer = 0;
    this.stats = {
      kills: {}, totalKills: 0, leaks: 0, leakByType: {}, damageByTower: {}, towerDamageTaken: 0,
      towersBuilt: 0, towersLost: 0, towersRemoved: 0, isolations: 0, reroutes: 0, items: 0, skills: 0,
      computeSpent: 0, intelSpent: 0, turnBacks: 0, timeline: [],
    };
    this.flow = null;
    this.routes = null;
    this.blocked = new Set();
    this.slow = new Set();
    this.recompute('init');
    this.events.length = 0;
  }

  // ------------------------------------------------------------ geometry
  tx(i) { return i % this.grid.W; }
  tz(i) { return (i / this.grid.W) | 0; }
  idx(x, z) { return x < 0 || z < 0 || x >= this.grid.W || z >= this.grid.H ? -1 : z * this.grid.W + x; }
  tileType(i) { return this.grid.type[i]; }
  emit(type, data = {}) { this.events.push({ type, time: this.time, ...data }); }
  drainEvents() { const e = this.events; this.events = []; return e; }

  towerById(id) { return this.towers.find((t) => t.id === id); }
  enemyById(id) { return this.enemies.find((e) => e.id === id && !e.dead); }
  towerAt(tile) { return this.towers.find((t) => t.tile === tile); }
  isolatorAt(tile) { return this.isolators.find((t) => t.tile === tile); }

  /** Effective stats of a tower, with level / branch overrides applied. */
  stat(tw) {
    const def = TOWERS[tw.type];
    if (tw.level < 2) return def;
    const up = tw.branch ? def.branches[tw.branch] : def.upgrade;
    return { ...def, ...up, name: def.name, upName: up.name, skill: def.skill, places: def.places, cost: def.cost };
  }

  blockedSet(extraAdd, extraRemove) {
    const s = new Set();
    for (const t of this.towers) if (t.onNode) s.add(t.tile);
    for (const i of this.isolators) s.add(i.tile);
    for (const h of this.holes) for (const t of h.tiles) s.add(t);
    if (extraAdd) for (const t of extraAdd) s.add(t);
    if (extraRemove) for (const t of extraRemove) s.delete(t);
    return s;
  }

  slowSet(extra) {
    const s = new Set();
    this.grid.type.forEach((t, i) => { if (t === 'legacy') s.add(i); });
    for (const d of this.downgrades) for (const t of d.tiles) s.add(t);
    if (extra) for (const t of extra) s.add(t);
    return s;
  }

  flowTo(tile) { return computeFlow(this.grid, [tile], this.blocked, this.slow); }
  edgeCost(a, b) { return ((this.slow.has(a) ? COST_SLOW : COST_LINK) + (this.slow.has(b) ? COST_SLOW : COST_LINK)) / 2; }

  // ------------------------------------------------------------ routing
  recompute(reason) {
    const blocked = this.blockedSet();
    const slow = this.slowSet();
    const flow = computeFlow(this.grid, Object.values(this.grid.exits), blocked, slow, this.flow?.next);
    const routes = {};
    for (const [k, e] of Object.entries(this.grid.entries)) routes[k] = routeFrom(flow, e);
    const old = this.routes;
    this.flow = flow; this.routes = routes; this.blocked = blocked; this.slow = slow;
    if (old) {
      const changes = [];
      for (const k of Object.keys(routes)) {
        if (old[k].join() !== routes[k].join()) changes.push({ entry: k, from: old[k], to: routes[k] });
      }
      if (changes.length) {
        this.stats.reroutes++;
        this.emit('reroute', { changes, reason });
      }
    }
    this.repathEnemies();
  }

  flowFor(e) {
    if (e.lure) return e.lureFlow;
    if (e.seek) return e.seek.flow;
    return this.flow;
  }

  repathEnemies() {
    for (const e of this.enemies) {
      if (e.dead || e.flying) continue;
      if (e.lure) {
        const hp = this.towerById(e.lure);
        if (!hp) e.lure = null;
        else {
          e.lureFlow = this.flowTo(hp.tile);
          if (!Number.isFinite(e.lureFlow.dist[e.from]) && !Number.isFinite(e.lureFlow.dist[e.to])) e.lure = null;
        }
      }
      if (e.seek) {
        const still = this.blocked.has(e.seek.node) && !this.blocked.has(e.seek.adj);
        if (!still) { e.seek = null; e.slamming = false; }
        else {
          e.seek.flow = this.flowTo(e.seek.adj);
          if (!Number.isFinite(e.seek.flow.dist[e.from]) && !Number.isFinite(e.seek.flow.dist[e.to])) { e.seek = null; e.slamming = false; }
        }
      }
      this.redirect(e);
    }
  }

  /** Re-evaluate an enemy's heading from where it stands: finish the edge or turn back. */
  redirect(e) {
    // Bosses commit to a path: they only re-plan when it is actually cut,
    // so short-lived hazards can never make them pace back and forth forever.
    if (e.boss && e.path && !e.path.some((t, i) => i >= e.path.indexOf(e.from) && this.blocked.has(t))) return;
    const flow = this.flowFor(e);
    if (e.from === e.to) {
      // standing on a tile that just closed: step off toward the best neighbour
      const n = this.blocked.has(e.from)
        ? this.grid.neighbors[e.from].filter((j) => !this.blocked.has(j)).sort((a, b) => flow.dist[a] - flow.dist[b])[0] ?? -1
        : flow.next[e.from];
      if (n >= 0 && !this.blocked.has(n) && !(e.seek && e.from === e.seek.adj)) { e.to = n; e.t = 0; }
      return;
    }
    let swap = false;
    if (this.blocked.has(e.to)) swap = !this.blocked.has(e.from);
    else if (!this.blocked.has(e.from)) {
      const edge = this.edgeCost(e.from, e.to);
      const back = e.t * edge + flow.dist[e.from];
      const ahead = (1 - e.t) * edge + flow.dist[e.to];
      swap = back + 0.5 < ahead;
    }
    if (swap) {
      const a = e.from; e.from = e.to; e.to = a; e.t = 1 - e.t;
      e.turnT = 0.8;
      this.stats.turnBacks++;
      this.emit('turnBack', { id: e.id });
    }
    if (e.boss) e.path = [e.from, ...routeFrom(this.flow, e.to)];
  }

  nextFor(e) {
    if (e.boss) {
      let i = e.path ? e.path.indexOf(e.from) : -1;
      if (i < 0 || i + 1 >= e.path.length || this.blocked.has(e.path[i + 1])) { e.path = routeFrom(this.flow, e.from); i = 0; }
      return e.path[i + 1] ?? e.from;
    }
    if (e.seek && e.from === e.seek.adj && !e.lure) return e.from;
    const n = this.flowFor(e).next[e.from];
    return n >= 0 && !this.blocked.has(n) ? n : e.from;
  }

  /**
   * Would making `tiles` impassable leave an entry or an enemy without a way out?
   * A process standing on a node can still walk off it (or turn back), so only
   * boss cuts (`strict`) also avoid occupied tiles.
   */
  checkSeal(tiles, strict = false) {
    const list = Array.isArray(tiles) ? tiles : [tiles];
    const blocked = this.blockedSet(list);
    const flow = computeFlow(this.grid, Object.values(this.grid.exits), blocked, this.slow);
    const sealed = [];
    for (const [k, t] of Object.entries(this.grid.entries)) {
      if (!Number.isFinite(flow.dist[t])) sealed.push({ kind: 'entry', key: k, tile: t });
    }
    const occupied = [];
    for (const e of this.enemies) {
      if (e.dead || e.flying) continue;
      const here = e.t < 0.5 ? e.from : e.to;
      if (strict && list.includes(here)) { occupied.push({ kind: 'enemy', id: e.id, tile: here }); continue; }
      const ways = [e.from, e.to].filter((t) => !blocked.has(t));
      if (!ways.some((t) => Number.isFinite(flow.dist[t]))) sealed.push({ kind: 'enemy', id: e.id, tile: here });
    }
    return { ok: !sealed.length && !occupied.length, sealed, occupied, flow };
  }

  /** Routes that would result from a hypothetical change (for previews). */
  previewRoutes({ block, unblock, slow } = {}) {
    const flow = computeFlow(this.grid, Object.values(this.grid.exits), this.blockedSet(block, unblock), this.slowSet(slow), this.flow.next);
    const routes = {};
    for (const [k, e] of Object.entries(this.grid.entries)) routes[k] = routeFrom(flow, e);
    const changed = Object.keys(routes).filter((k) => routes[k].join() !== this.routes[k].join());
    return { routes, changed };
  }

  sealReason(res) {
    const names = res.sealed.map((s) => (s.kind === 'entry' ? `入口 ${s.key}` : '场上进程'));
    return `拒绝执行：会封死${[...new Set(names)].join('、')}的通路`;
  }

  // ------------------------------------------------------------ building
  canPlace(type, tile, { free = false } = {}) {
    const def = TOWERS[type];
    if (tile < 0) return { ok: false, reason: '超出网络范围' };
    const tt = this.grid.type[tile];
    if (!def.places.includes(tt)) {
      const where = def.places.includes('platform') ? '只能部署在设备平台上' : def.places.length === 1 ? '只能部署在交换节点上' : def.places.includes('node') ? '只能部署在链路或交换节点上' : '只能部署在链路上';
      return { ok: false, reason: `${def.name}${where}` };
    }
    if (this.towerAt(tile)) return { ok: false, reason: '该位置已有设备' };
    if (this.isolatorAt(tile)) return { ok: false, reason: '节点上有应急隔离器' };
    if (this.holes.some((h) => h.tiles.includes(tile))) return { ok: false, reason: '该链路已失效' };
    if (this.pendingHoles.some((h) => h.tiles.includes(tile))) return { ok: false, reason: '该链路即将被首领切断' };
    if (!free && this.compute < def.cost) return { ok: false, reason: `算力不足（需要 ${def.cost}）` };
    if (tt === 'node') {
      if (!free && this.intel < def.nodeIntel) return { ok: false, reason: `情报不足（隔离需要 ${def.nodeIntel}）` };
      const cd = this.nodeCd.get(tile) || 0;
      if (!free && cd > 0) return { ok: false, reason: `节点复通冷却中（${Math.ceil(cd)} 秒）` };
      const seal = this.checkSeal(tile);
      if (!seal.ok) return { ok: false, reason: this.sealReason(seal), seal };
    }
    return { ok: true };
  }

  place(type, tile, dir = 0, opts = {}) {
    const res = this.canPlace(type, tile, opts);
    if (!res.ok) { this.emit('refused', { reason: res.reason, tile, seal: res.seal }); return null; }
    const def = TOWERS[type];
    const onNode = this.grid.type[tile] === 'node';
    if (!opts.free) {
      this.compute -= def.cost;
      this.stats.computeSpent += def.cost;
      if (onNode) { this.intel -= def.nodeIntel; this.stats.intelSpent += def.nodeIntel; }
    }
    const tw = {
      id: this.nextId++, type, tile, x: this.tx(tile), z: this.tz(tile), dir, level: 1, branch: null,
      hp: def.hp, maxHp: def.hp, shield: 0, shieldT: 0, encT: 0, cd: 0.3, skillCd: 0, blocked: [],
      invested: opts.free ? def.cost : def.cost, onNode, wreckT: 0, failUsed: false, holdT: 0, born: this.time,
      healing: [], lastHit: -9, lastAttack: -9, aim: null,
    };
    this.towers.push(tw);
    this.stats.towersBuilt++;
    this.emit('place', { id: tw.id, tile, tower: type });
    if (onNode) {
      this.stats.isolations++;
      this.emit('isolate', { tile, by: type });
      this.recompute('isolate');
    }
    return tw;
  }

  upgradeInfo(tw) {
    const def = TOWERS[tw.type];
    if (tw.level >= 2) return [];
    if (def.branches) return Object.entries(def.branches).map(([key, b]) => ({ branch: key, name: b.name, desc: b.desc, cost: b.cost, intel: b.intel }));
    if (def.upgrade) return [{ branch: null, name: def.upgrade.name, desc: def.upgrade.desc, cost: def.upgrade.cost, intel: 0 }];
    return [];
  }

  upgrade(id, branch = null, { free = false } = {}) {
    const tw = this.towerById(id);
    if (!tw) return false;
    const opt = this.upgradeInfo(tw).find((o) => o.branch === branch);
    if (!opt) return false;
    if (!free) {
      if (this.compute < opt.cost) { this.emit('refused', { reason: `算力不足（需要 ${opt.cost}）`, tile: tw.tile }); return false; }
      if (this.intel < opt.intel) { this.emit('refused', { reason: `情报不足（需要 ${opt.intel}）`, tile: tw.tile }); return false; }
      this.compute -= opt.cost; this.intel -= opt.intel;
      this.stats.computeSpent += opt.cost; this.stats.intelSpent += opt.intel;
    }
    tw.level = 2; tw.branch = branch;
    tw.invested += opt.cost;
    const s = this.stat(tw);
    const gain = s.hp - tw.maxHp;
    tw.maxHp = s.hp; tw.hp = Math.min(s.hp, tw.hp + Math.max(0, gain));
    this.emit('upgrade', { id: tw.id, tile: tw.tile, branch });
    return true;
  }

  previewRemoval(id) {
    const tw = this.towerById(id);
    if (!tw || !tw.onNode) return null;
    return this.previewRoutes({ unblock: [tw.tile] });
  }

  remove(id) {
    const tw = this.towerById(id);
    if (!tw) return false;
    const refund = Math.floor(tw.invested * ECON.refund);
    this.compute += refund;
    this.stats.towersRemoved++;
    this.emit('remove', { id: tw.id, tile: tw.tile, refund, tower: tw.type });
    this.dropTower(tw, 'removed');
    return true;
  }

  trapTargets(tw) {
    return this.enemies.filter((e) => !e.dead && !e.boss && (e.lure === tw.id || e.blockedBy === tw.id));
  }

  useSkill(id) {
    const tw = this.towerById(id);
    if (!tw) return false;
    const def = TOWERS[tw.type];
    if (!def.skill) return false;
    if (tw.encT > 0) { this.emit('refused', { reason: '设备已被加密，无法释放技能', tile: tw.tile }); return false; }
    if (tw.skillCd > 0) { this.emit('refused', { reason: `技能冷却中（${Math.ceil(tw.skillCd)} 秒）`, tile: tw.tile }); return false; }
    const s = this.stat(tw);
    let caught = null;
    if (def.skill.id === 'trap') {
      caught = this.trapTargets(tw);
      // an empty trap is refused rather than silently burning the cooldown
      if (!caught.length) { this.emit('refused', { reason: '还没有进程被这只蜜罐诱来', tile: tw.tile }); return false; }
    }
    tw.skillCd = def.skill.cd;
    this.stats.skills++;
    if (def.skill.id === 'trap') {
      for (const e of caught) { e.trapT = def.skill.dur; e.trapDps = s.trapDps || 0; this.reveal(e); }
      this.emit('skill', { id: tw.id, skill: 'trap', targets: caught.map((e) => e.id) });
    } else if (def.skill.id === 'failover') {
      const targets = this.towers.filter((o) => Math.hypot(o.x - tw.x, o.z - tw.z) <= def.skill.radius);
      for (const o of targets) { o.shield = def.skill.shield; o.shieldT = def.skill.dur; o.encT = 0; }
      this.emit('skill', { id: tw.id, skill: 'failover', targets: targets.map((o) => o.id), radius: def.skill.radius });
    }
    return true;
  }

  // ------------------------------------------------------------ items
  downgradeTiles(center) {
    const cx = this.tx(center), cz = this.tz(center);
    const r = ITEMS.downgrade.radius;
    const out = [];
    for (let dz = -r; dz <= r; dz++) {
      for (let dx = -r; dx <= r; dx++) {
        const i = this.idx(cx + dx, cz + dz);
        if (i < 0) continue;
        const t = this.grid.type[i];
        if (t === 'link' || t === 'node' || t === 'legacy') out.push(i);
      }
    }
    return out;
  }

  canUseItem(item, target) {
    const def = ITEMS[item];
    if (this.itemCd[item] > 0) return { ok: false, reason: `${def.name}冷却中（${Math.ceil(this.itemCd[item])} 秒）` };
    if (def.cost.compute && this.compute < def.cost.compute) return { ok: false, reason: `算力不足（需要 ${def.cost.compute}）` };
    if (def.cost.intel && this.intel < def.cost.intel) return { ok: false, reason: `情报不足（需要 ${def.cost.intel}）` };
    if (item === 'backup') {
      const tw = this.towerById(target);
      if (!tw) return { ok: false, reason: '请选择一座友塔' };
      if (tw.hp >= tw.maxHp && tw.encT <= 0) return { ok: false, reason: '该设备运行正常，无需还原' };
      return { ok: true };
    }
    if (target < 0) return { ok: false, reason: '超出网络范围' };
    if (item === 'isolator') {
      if (this.grid.type[target] !== 'node') return { ok: false, reason: '应急隔离器只能插入交换节点' };
      if (this.towerAt(target) || this.isolatorAt(target)) return { ok: false, reason: '该节点已被隔离' };
      if (this.holes.some((h) => h.tiles.includes(target))) return { ok: false, reason: '该链路已失效' };
      const cd = this.nodeCd.get(target) || 0;
      if (cd > 0) return { ok: false, reason: `节点复通冷却中（${Math.ceil(cd)} 秒）` };
      const seal = this.checkSeal(target);
      if (!seal.ok) return { ok: false, reason: this.sealReason(seal), seal };
      return { ok: true };
    }
    if (item === 'downgrade') {
      if (!this.downgradeTiles(target).length) return { ok: false, reason: '范围内没有链路' };
      return { ok: true };
    }
    return { ok: false, reason: '未知道具' };
  }

  useItem(item, target) {
    const res = this.canUseItem(item, target);
    if (!res.ok) { this.emit('refused', { reason: res.reason, tile: item === 'backup' ? this.towerById(target)?.tile : target, seal: res.seal }); return false; }
    const def = ITEMS[item];
    if (def.cost.compute) { this.compute -= def.cost.compute; this.stats.computeSpent += def.cost.compute; }
    if (def.cost.intel) { this.intel -= def.cost.intel; this.stats.intelSpent += def.cost.intel; }
    this.itemCd[item] = def.cd;
    this.stats.items++;
    if (item === 'isolator') {
      this.isolators.push({ id: this.nextId++, tile: target, x: this.tx(target), z: this.tz(target), hp: def.hp, maxHp: def.hp, t: def.dur, dur: def.dur });
      this.emit('item', { item, tile: target });
      this.emit('isolate', { tile: target, by: 'isolator' });
      this.stats.isolations++;
      this.recompute('isolate');
    } else if (item === 'downgrade') {
      const tiles = this.downgradeTiles(target);
      this.downgrades.push({ id: this.nextId++, center: target, tiles, t: def.dur, dur: def.dur });
      this.emit('item', { item, tile: target, tiles });
      this.recompute('downgrade');
    } else {
      const tw = this.towerById(target);
      tw.hp = Math.min(tw.maxHp, tw.hp + tw.maxHp * def.heal);
      tw.encT = 0;
      this.emit('item', { item, tile: tw.tile, id: tw.id });
    }
    return true;
  }

  // ------------------------------------------------------------ waves
  forecast(k = this.waveIndex) {
    // Threats of wave index k (0-based), grouped by entry.
    const wave = this.map.waves[k];
    if (!wave) return null;
    const out = {};
    for (const [type, entry, n] of wave) {
      out[entry] = out[entry] || {};
      out[entry][type] = (out[entry][type] || 0) + n;
    }
    return out;
  }

  callWave() {
    if (this.over || this.mode === 'demo') return false;
    if (this.waveState === 'prep') { this.startWave(); return true; }
    if (this.waveState === 'between') {
      const bonus = Math.floor(this.countdown * ECON.earlyBonus);
      this.compute += bonus;
      if (bonus > 0) this.emit('bonus', { amount: bonus });
      this.startWave();
      return true;
    }
    return false;
  }

  startWave() {
    if (this.waveIndex >= this.totalWaves) return;
    const wave = this.map.waves[this.waveIndex];
    this.waveIndex++;
    this.waveState = 'active';
    for (const [type, entry, n, gap, delay] of wave) {
      for (let k = 0; k < n; k++) this.spawnQueue.push({ at: this.time + 0.6 + delay + k * gap, type, entry });
    }
    this.spawnQueue.sort((a, b) => a.at - b.at);
    if (this.waveIndex > 1) {
      this.compute += ECON.waveBonus + ECON.waveBonusPer * (this.waveIndex - 1);
      this.intel += ECON.waveIntel;
    }
    const boss = wave.find((w) => ENEMIES[w[0]].boss);
    this.stats.timeline.push({ t: this.time, kind: 'wave', wave: this.waveIndex });
    this.emit('wave', { wave: this.waveIndex, boss: boss ? boss[0] : null, flood: isSurgeWave(wave) });
  }

  updateWaves(dt) {
    if (this.mode === 'demo') return;
    while (this.spawnQueue.length && this.spawnQueue[0].at <= this.time) {
      const s = this.spawnQueue.shift();
      this.spawn(s.type, s.entry);
    }
    if (this.waveState === 'active' && !this.spawnQueue.length) {
      if (this.waveIndex >= this.totalWaves) {
        if (!this.enemies.length) this.finish('victory');
      } else {
        this.waveState = 'between';
        this.countdown = ECON.countdown;
      }
    } else if (this.waveState === 'between') {
      if (!this.enemies.length && this.countdown > 6) this.countdown = 6;
      this.countdown -= dt;
      if (this.countdown <= 0) this.startWave();
    }
  }

  finish(result) {
    if (this.over) return;
    this.over = result;
    this.emit('over', { result });
  }

  // ------------------------------------------------------------ enemies
  spawn(type, entry, opts = {}) {
    const def = ENEMIES[type];
    const start = this.grid.entries[entry];
    const hpScale = def.boss ? 1 : 1 + Math.max(0, this.waveIndex - 1) * (this.map.hpGrowth ?? 0.07) + (opts.hpBonus || 0);
    const e = {
      id: this.nextId++, type, def, entry, boss: !!def.boss, flying: !!def.flying,
      hp: Math.round(def.hp * hpScale), maxHp: Math.round(def.hp * hpScale),
      shield: 0, shieldMax: 0, from: start, to: start, t: 0,
      lane: def.boss ? 0 : (this.rng.next() - 0.5) * 0.44,
      speed: def.speed * (def.boss ? 1 : 0.94 + this.rng.next() * 0.12),
      revealed: !def.stealth, blockedBy: null, lure: null, seek: null, passed: new Set(),
      slowT: 0, slowF: 0, trapT: 0, trapDps: 0, tagT: 0, burnT: 0, turnT: 0,
      cd: 0.5, rcd: 1 + this.rng.next(), scd: 2 + this.rng.next() * 1.5, born: this.time,
      replicated: false, clone: false, dead: false, x: this.tx(start), z: this.tz(start), heading: 0,
      lastAttack: -9, lastHit: -9,
    };
    if (e.flying) {
      let best = null, bd = Infinity;
      for (const t of Object.values(this.grid.exits)) {
        const d = Math.hypot(this.tx(t) - e.x, this.tz(t) - e.z);
        if (d < bd) { bd = d; best = t; }
      }
      e.flight = { sx: e.x + e.lane * 2, sz: e.z + e.lane, ex: this.tx(best), ez: this.tz(best), len: bd, s: 0, exit: best };
    } else {
      e.to = this.nextFor(e);
    }
    if (def.boss) {
      e.phase = 1; e.abilityCd = type === 'boss_wankui' ? 6 : type === 'boss_mirage' ? 5 : 6;
      e.spawnCd = 6; e.stormCd = 5; e.pending = null; e.detectedT = 0; e.armor = false;
      this.emit('boss', { id: e.id, boss: type, entry });
    }
    this.enemies.push(e);
    this.emit('spawn', { id: e.id, enemy: type, entry });
    if (!this.seen.has(type)) { this.seen.add(type); this.emit('newThreat', { enemy: type, entry }); }
    return e;
  }

  /** Place an enemy part-way along an entry's current route (used by demos). */
  spawnAt(type, entry, progress, opts = {}) {
    const e = this.spawn(type, entry, opts);
    if (e.flying) { e.flight.s = Math.min(0.9, progress / e.flight.len); this.updatePosition(e); return e; }
    const route = this.routes[entry];
    const k = Math.min(Math.floor(progress), route.length - 2);
    e.from = route[k]; e.to = route[k + 1]; e.t = Math.min(0.99, progress - k);
    if (opts.replicated) e.replicated = true;
    this.updatePosition(e);
    return e;
  }

  isHidden(e) {
    if (e.type === 'boss_shadow') return e.phase === 1 && e.detectedT <= 0;
    return !e.revealed;
  }

  reveal(e) {
    if (e.type === 'boss_shadow') { e.detectedT = 1.6; return; }
    if (!e.revealed) { e.revealed = true; this.emit('reveal', { id: e.id }); }
  }

  posTile(e) { return e.t < 0.5 ? e.from : e.to; }

  updatePosition(e) {
    let x, z;
    if (e.flying) {
      const f = e.flight;
      x = f.sx + (f.ex - f.sx) * f.s; z = f.sz + (f.ez - f.sz) * f.s;
      e.heading = Math.atan2(f.ex - f.sx, f.ez - f.sz);
    } else {
      const ax = this.tx(e.from), az = this.tz(e.from), bx = this.tx(e.to), bz = this.tz(e.to);
      x = ax + (bx - ax) * e.t; z = az + (bz - az) * e.t;
      if (e.from !== e.to) e.heading = Math.atan2(bx - ax, bz - az);
    }
    e.x = x; e.z = z;
  }

  distToExit(e) {
    if (e.flying) return (1 - e.flight.s) * e.flight.len * 10;
    const f = this.flow;
    const a = f.dist[e.from], b = f.dist[e.to];
    const edge = this.edgeCost(e.from, e.to);
    return Math.min(a + e.t * edge, b + (1 - e.t) * edge);
  }

  damageEnemy(e, amount, { source = null, kind = 'hit', strip = 1 } = {}) {
    if (e.dead) return;
    if (e.tagT > 0) amount *= 1.5;
    if (e.armor && (kind === 'shot' || kind === 'pierce' || kind === 'suppress')) amount *= 0.6;
    const src = source != null ? this.towerById(source) : null;
    let dealt = 0;
    if (e.shield > 0) {
      const absorbed = Math.min(e.shield, amount * strip);
      e.shield -= absorbed;
      dealt += absorbed;
      amount -= absorbed / strip;
      if (e.shield <= 0.01) { e.shield = 0; this.emit('shieldBreak', { id: e.id, x: e.x, z: e.z }); }
    }
    if (amount > 0) { dealt += Math.min(e.hp, amount); e.hp -= amount; }
    if (src) this.stats.damageByTower[src.type] = (this.stats.damageByTower[src.type] || 0) + dealt;
    e.lastHit = this.time;
    if (kind !== 'dot') this.emit('hit', { id: e.id, amount: dealt, kind, x: e.x, z: e.z, flying: e.flying });
    if (e.hp <= 0) this.killEnemy(e);
  }

  killEnemy(e) {
    if (e.dead) return;
    e.dead = true;
    e.hp = 0;
    this.compute += e.clone ? Math.floor(e.def.bounty / 2) : e.def.bounty;
    if (e.def.intel) this.intel += e.def.intel;
    this.stats.kills[e.type] = (this.stats.kills[e.type] || 0) + 1;
    this.stats.totalKills++;
    this.emit('death', { id: e.id, enemy: e.type, x: e.x, z: e.z, flying: e.flying, bounty: e.def.bounty });
    if (e.def.payload && !e.revealed) {
      const p = e.def.payload;
      this.emit('payload', { x: e.x, z: e.z, radius: p.radius });
      for (const tw of [...this.towers]) {
        if (Math.hypot(tw.x - e.x, tw.z - e.z) <= p.radius) this.damageTower(tw, p.dmg, { enemy: e, kind: 'payload' });
      }
    }
    if (e.boss) {
      this.emit('bossDown', { id: e.id, boss: e.type });
      this.pendingHoles = [];
    }
  }

  leak(e) {
    e.dead = true;
    this.integrity = Math.max(0, this.integrity - e.def.leak);
    this.stats.leaks++;
    this.stats.leakByType[e.type] = (this.stats.leakByType[e.type] || 0) + 1;
    this.stats.timeline.push({ t: this.time, kind: 'leak', enemy: e.type });
    const exit = e.flying ? e.flight.exit : e.from;
    this.emit('leak', { id: e.id, enemy: e.type, tile: exit, amount: e.def.leak });
    if (this.integrity <= 0) this.finish('defeat');
  }

  // ------------------------------------------------------------ towers
  damageTower(tw, amount, { enemy = null, kind = 'melee' } = {}) {
    if (tw.dead || tw.wreckT > 0) return;
    let absorbed = 0;
    if (tw.shield > 0) {
      absorbed = Math.min(tw.shield, amount);
      tw.shield -= absorbed; amount -= absorbed;
      if (tw.shield <= 0) { tw.shield = 0; this.emit('shieldBreak', { id: tw.id, tower: true, x: tw.x, z: tw.z }); }
    }
    tw.hp -= amount;
    tw.lastHit = this.time;
    this.stats.towerDamageTaken += amount;
    this.emit('towerHit', { id: tw.id, amount, absorbed, kind, from: enemy?.id ?? null, x: tw.x, z: tw.z });
    if (tw.hp <= 0) this.destroyTower(tw, kind);
  }

  destroyTower(tw, kind) {
    const s = this.stat(tw);
    if (s.failClosed && !tw.failUsed) {
      tw.hp = 0; tw.wreckT = s.failClosed; tw.failUsed = true;
      this.emit('failClosed', { id: tw.id, tile: tw.tile });
      return;
    }
    this.stats.towersLost++;
    this.stats.timeline.push({ t: this.time, kind: 'towerLost', tower: tw.type });
    this.emit('towerDestroyed', { id: tw.id, tile: tw.tile, tower: tw.type, onNode: tw.onNode, x: tw.x, z: tw.z });
    this.dropTower(tw, kind);
  }

  dropTower(tw) {
    tw.dead = true;
    this.towers = this.towers.filter((t) => t !== tw);
    this.releaseFrom(tw.id);
    if (tw.onNode) {
      this.nodeCd.set(tw.tile, ECON.nodeCooldown);
      this.emit('restore', { tile: tw.tile });
      this.recompute('restore');
    } else {
      this.repathEnemies();
    }
  }

  releaseFrom(id) {
    for (const e of this.enemies) {
      if (e.blockedBy === id) e.blockedBy = null;
      if (e.lure === id) { e.lure = null; }
    }
  }

  inZone(tw, s, x, z) {
    const [dx, dz] = DIRS[tw.dir];
    const rx = x - tw.x, rz = z - tw.z;
    const fwd = rx * dx + rz * dz;
    const side = Math.abs(rx * -dz + rz * dx);
    return fwd >= -0.25 && fwd <= s.len + 0.3 && side <= s.halfW;
  }

  updateTowers(dt) {
    for (const tw of [...this.towers]) {
      if (tw.dead) continue;
      if (tw.wreckT > 0) {
        tw.wreckT -= dt;
        if (tw.wreckT <= 0) { tw.wreckT = 0; this.destroyTower(tw, 'melee'); }
        continue;
      }
      if (tw.encT > 0) { tw.encT -= dt; if (tw.encT <= 0) { tw.encT = 0; this.emit('decrypt', { id: tw.id }); } }
      if (tw.shieldT > 0) { tw.shieldT -= dt; if (tw.shieldT <= 0) { tw.shieldT = 0; tw.shield = 0; } }
      tw.skillCd = Math.max(0, tw.skillCd - dt);
      tw.cd -= dt;
      tw.blocked = tw.blocked.filter((id) => { const e = this.enemyById(id); return e && e.blockedBy === tw.id; });
      const s = this.stat(tw);

      // Intel for holding a contested isolation.
      if (tw.onNode && this.enemies.some((e) => !e.dead && !e.flying && Math.hypot(e.x - tw.x, e.z - tw.z) < 1.6)) {
        tw.holdT += dt;
        if (tw.holdT >= ECON.holdIntelEvery) {
          tw.holdT = 0; this.intel += 1;
          this.emit('intel', { tile: tw.tile, amount: 1 });
        }
      }
      tw.healing = [];
      if (tw.encT > 0) continue;

      if (tw.type === 'firewall' || tw.type === 'honeypot') {
        const blocked = tw.blocked.map((id) => this.enemyById(id)).filter(Boolean);
        if (tw.type === 'firewall' && tw.level >= 2) for (const e of blocked) this.damageEnemy(e, 9 * dt, { source: tw.id, kind: 'dot' });
        if (tw.cd <= 0 && blocked.length) {
          blocked.sort((a, b) => this.distToExit(a) - this.distToExit(b));
          const e = blocked[0];
          tw.cd = s.interval; tw.lastAttack = this.time; tw.aim = { x: e.x, z: e.z };
          this.emit('towerAttack', { id: tw.id, target: e.id, kind: tw.type, x: e.x, z: e.z });
          this.damageEnemy(e, s.dmg, { source: tw.id, kind: tw.type });
        }
      } else if (tw.type === 'interceptor') {
        const inZone = this.enemies.filter((e) => !e.dead && this.inZone(tw, s, e.x, e.z));
        const targets = inZone.filter((e) => !this.isHidden(e));
        if (!targets.length) continue;
        targets.sort((a, b) => this.distToExit(a) - this.distToExit(b) || a.id - b.id);
        if (tw.branch === 'suppress') {
          targets.sort((a, b) => (a.slowT > 0.3 ? 1 : 0) - (b.slowT > 0.3 ? 1 : 0) || this.distToExit(a) - this.distToExit(b) || a.id - b.id);
        }
        const e = targets[0];
        tw.aim = { x: e.x, z: e.z, id: e.id };
        if (tw.cd > 0) continue;
        tw.cd = s.interval; tw.lastAttack = this.time;
        if (tw.branch === 'pierce') {
          this.emit('beam', { id: tw.id, dir: tw.dir, len: s.len });
          for (const o of inZone.slice()) this.damageEnemy(o, s.dmg, { source: tw.id, kind: 'pierce' });
        } else {
          const d = Math.hypot(e.x - tw.x, e.z - tw.z);
          const kind = tw.branch === 'suppress' ? 'suppress' : 'shot';
          this.shots.push({ id: this.nextId++, kind, sx: tw.x, sz: tw.z, target: e.id, tx: e.x, tz: e.z, ty: e.flying ? e.def.height : 0.2, t: 0, dur: Math.max(0.05, d / (kind === 'suppress' ? 18 : 14)), dmg: s.dmg, source: tw.id, slow: s.slow || 0, slowDur: s.slowDur || 0 });
          this.emit('towerAttack', { id: tw.id, target: e.id, kind, x: e.x, z: e.z });
        }
      } else if (tw.type === 'sandbox') {
        const inR = this.enemies.filter((e) => !e.dead && !e.flying && Math.hypot(e.x - tw.x, e.z - tw.z) <= s.radius);
        for (const e of inR) this.reveal(e);
        if (tw.cd <= 0 && inR.length) {
          tw.cd = s.interval; tw.lastAttack = this.time;
          this.emit('pulse', { id: tw.id, x: tw.x, z: tw.z, radius: s.radius, level: tw.level });
          for (const e of inR) this.damageEnemy(e, s.dmg, { source: tw.id, kind: 'pulse', strip: s.stripShield || 1 });
        }
      } else if (tw.type === 'repair') {
        const hurt = this.towers
          .filter((o) => o !== tw && !o.dead && o.wreckT <= 0 && o.hp < o.maxHp && Math.hypot(o.x - tw.x, o.z - tw.z) <= s.radius)
          .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp || a.id - b.id)
          .slice(0, s.targets);
        for (const o of hurt) {
          o.hp = Math.min(o.maxHp, o.hp + s.heal * dt);
          tw.healing.push(o.id);
          tw.lastAttack = this.time;
        }
      }
    }
  }

  // ------------------------------------------------------------ luring & blocking
  updateLures(dt) {
    this.lureTimer -= dt;
    if (this.lureTimer > 0) return;
    this.lureTimer = 0.2;
    const pots = this.towers.filter((t) => t.type === 'honeypot' && t.wreckT <= 0);
    for (const hp of pots) {
      const s = this.stat(hp);
      let count = this.enemies.filter((e) => !e.dead && e.lure === hp.id).length;
      if (count >= s.lureCap) continue;
      const flow = this.flowTo(hp.tile);
      for (const e of this.enemies) {
        if (count >= s.lureCap) break;
        if (e.dead || e.flying || e.boss || e.lure || e.blockedBy || e.passed.has(hp.id)) continue;
        const canLure = e.def.lurable || (e.type === 'trojan' && (e.revealed || s.luresTrojan));
        if (!canLure) continue;
        if (Math.hypot(e.x - hp.x, e.z - hp.z) > s.lureRadius) continue;
        const here = this.posTile(e);
        if (!(flow.dist[here] <= (s.lureRadius + 0.6) * COST_LINK)) continue;
        e.lure = hp.id; e.lureFlow = flow;
        count++;
        if (s.tag) { e.tagT = 999; }
        this.emit('lured', { id: e.id, by: hp.id });
        this.redirect(e);
      }
    }
  }

  adjacent(a, b) { return Math.abs(this.tx(a) - this.tx(b)) + Math.abs(this.tz(a) - this.tz(b)) === 1; }

  checkBlocking(e) {
    if (e.blockedBy || e.trapT > 0 || e.flying) return;
    for (const tw of this.towers) {
      if (!BLOCKER_TYPES.has(tw.type) || tw.wreckT > 0 || e.passed.has(tw.id)) continue;
      if (tw.onNode) {
        const here = this.posTile(e);
        if (!this.adjacent(here, tw.tile) || Math.hypot(e.x - tw.x, e.z - tw.z) > 1.12) continue;
      } else {
        if (e.to !== tw.tile && e.from !== tw.tile) continue;
        if (Math.hypot(e.x - tw.x, e.z - tw.z) > (e.lure === tw.id ? 0.66 : 0.5)) continue;
      }
      const s = this.stat(tw);
      const cap = tw.type === 'honeypot' ? s.lureCap : s.block;
      let used = 0;
      for (const id of tw.blocked) { const o = this.enemyById(id); if (o && o.blockedBy === tw.id) used += tw.type === 'honeypot' ? 1 : o.def.weight; }
      const need = tw.type === 'honeypot' ? 1 : e.def.weight;
      if (used === 0 || used + need <= cap) {
        e.blockedBy = tw.id;
        tw.blocked.push(e.id);
        e.cd = Math.min(e.cd, 0.45);
        this.reveal(e);
        if (tw.type === 'honeypot' && s.tag) e.tagT = 999;
        this.emit('block', { id: e.id, by: tw.id });
        return;
      }
      e.passed.add(tw.id);
      if (e.lure === tw.id) e.lure = null;
    }
  }

  // ------------------------------------------------------------ enemy behaviour
  meleeAttack(e, tw) {
    e.cd = e.def.melee.interval;
    e.lastAttack = this.time;
    this.emit('enemyAttack', { id: e.id, to: tw.id, kind: 'melee' });
    const s = this.stat(tw);
    this.damageTower(tw, e.def.melee.dmg, { enemy: e, kind: 'melee' });
    if (s.reflect && !e.dead) this.damageEnemy(e, e.def.melee.dmg * s.reflect, { source: tw.id, kind: 'reflect' });
  }

  rangedAttack(e, dt) {
    const r = e.def.ranged;
    e.rcd -= dt;
    if (e.rcd > 0) return;
    let best = null, bd = Infinity;
    for (const tw of this.towers) {
      if (tw.wreckT > 0) continue;
      const d = Math.hypot(tw.x - e.x, tw.z - e.z);
      if (d > r.range) continue;
      // Honeypots first; then towers not already encrypted; then nearest.
      const score = d + (tw.type === 'honeypot' ? -100 : 0) + (tw.encT > 0 ? 10 : 0);
      if (score < bd) { bd = score; best = tw; }
    }
    if (!best) { e.rcd = 0.25; return; }
    e.rcd = r.interval;
    e.lastAttack = this.time;
    const d = Math.hypot(best.x - e.x, best.z - e.z);
    this.shots.push({ id: this.nextId++, kind: e.boss ? 'bosslock' : 'lock', sx: e.x, sz: e.z, sy: e.def.height + (e.boss ? 1.4 : 0.5), toTower: best.id, tx: best.x, tz: best.z, t: 0, dur: Math.max(0.2, d / 4.5), dmg: r.dmg, encrypt: r.encrypt, source: e.id });
    this.emit('enemyAttack', { id: e.id, to: best.id, kind: 'ranged' });
  }

  updateSeek(e) {
    if (e.seek || e.lure || e.blockedBy) return;
    const targets = [...this.towers.filter((t) => t.onNode).map((t) => t.tile), ...this.isolators.map((i) => i.tile)];
    if (!targets.length) return;
    const here = this.posTile(e);
    let best = null;
    for (const node of targets) {
      for (const adj of this.grid.neighbors[node]) {
        if (this.blocked.has(adj)) continue;
        const flow = this.flowTo(adj);
        const d = flow.dist[here];
        if (d <= e.def.seek * COST_LINK && (!best || d < best.d)) best = { node, adj, flow, d };
      }
    }
    if (!best) return;
    e.seek = { node: best.node, adj: best.adj, flow: best.flow };
    this.emit('seek', { id: e.id, node: best.node });
    this.redirect(e);
  }

  slamNode(e, dt) {
    e.cd -= dt;
    if (e.cd > 0) return;
    const node = e.seek.node;
    const s = e.def.slam;
    e.cd = s.interval; e.lastAttack = this.time;
    const tw = this.towerAt(node);
    this.emit('slam', { id: e.id, tile: node });
    if (tw && tw.wreckT <= 0) this.damageTower(tw, s.dmg, { enemy: e, kind: 'slam' });
    else {
      const iso = this.isolatorAt(node);
      if (iso) this.damageIsolator(iso, s.dmg);
    }
  }

  damageIsolator(iso, amount) {
    iso.hp -= amount;
    this.emit('isolatorHit', { tile: iso.tile, amount });
    if (iso.hp <= 0) this.dropIsolator(iso, 'destroyed');
  }

  dropIsolator(iso, why) {
    this.isolators = this.isolators.filter((i) => i !== iso);
    this.nodeCd.set(iso.tile, ECON.nodeCooldown);
    this.emit('restore', { tile: iso.tile, why });
    this.recompute('restore');
  }

  updatePacker(e, dt) {
    const s = e.def.shield;
    e.scd -= dt;
    if (e.scd > 0) return;
    const allies = this.enemies
      .filter((o) => !o.dead && o !== e && o.type !== 'packer' && o.shield < s.amount * 0.5 && Math.hypot(o.x - e.x, o.z - e.z) <= s.radius)
      .slice(0, s.max);
    if (!allies.length) { e.scd = 0.5; return; }
    e.scd = s.interval;
    e.lastAttack = this.time;
    for (const o of allies) { o.shield = s.amount; o.shieldMax = s.amount; }
    this.emit('shieldCast', { id: e.id, targets: allies.map((o) => o.id), radius: s.radius });
  }

  updateEnemies(dt) {
    for (let k = 0; k < this.enemies.length; k++) {
      const e = this.enemies[k];
      if (e.dead) continue;
      e.slowT = Math.max(0, e.slowT - dt);
      e.turnT = Math.max(0, e.turnT - dt);
      if (e.trapT > 0) {
        e.trapT = Math.max(0, e.trapT - dt);
        if (e.trapDps) this.damageEnemy(e, e.trapDps * dt, { kind: 'dot' });
        if (e.dead) continue;
      }
      // Detection by legacy protocol.
      if (!e.flying && this.slow.has(this.posTile(e))) this.reveal(e);
      if (e.type === 'boss_shadow') {
        e.detectedT = Math.max(0, e.detectedT - dt);
        if (this.towers.some((t) => t.type === 'sandbox' && t.encT <= 0 && Math.hypot(t.x - e.x, t.z - e.z) <= this.stat(t).radius + 0.3)) e.detectedT = 1.6;
        if (e.blockedBy || this.slow.has(this.posTile(e))) e.detectedT = 1.6;
      }
      if (e.flying) {
        const f = e.flight;
        const v = e.speed * (e.slowT > 0 ? 1 - e.slowF : 1);
        f.s += (v * dt) / f.len;
        this.updatePosition(e);
        if (f.s >= 1) this.leak(e);
        continue;
      }
      if (e.def.ranged && e.trapT <= 0) this.rangedAttack(e, dt);
      if (e.def.shield && e.trapT <= 0) this.updatePacker(e, dt);
      if (e.boss) this.updateBoss(e, dt);
      if (e.def.slam && e.trapT <= 0) {
        e.seekCd = (e.seekCd || 0) - dt;
        if (e.seekCd <= 0) { e.seekCd = 0.4; this.updateSeek(e); }
      }
      if (e.trapT > 0) continue;
      if (e.blockedBy) {
        const tw = this.towerById(e.blockedBy);
        if (!tw || tw.wreckT > 0) { e.blockedBy = null; }
        else {
          e.cd -= dt;
          if (e.cd <= 0) this.meleeAttack(e, tw);
          continue;
        }
      }
      if (e.seek && !e.lure && this.posTile(e) === e.seek.adj && Math.hypot(e.x - this.tx(e.seek.adj), e.z - this.tz(e.seek.adj)) < 0.12) {
        e.slamming = true;
        this.slamNode(e, dt);
        continue;
      }
      e.slamming = false;
      const v = e.speed * (e.slowT > 0 ? 1 - e.slowF : 1) * (this.slow.has(this.posTile(e)) ? SLOW_FACTOR : 1);
      if (e.from === e.to) {
        e.to = this.nextFor(e);
        e.t = 0;
      }
      if (e.from !== e.to) {
        e.t += v * dt;
        let guard = 0;
        while (e.t >= 1 && !e.dead && guard++ < 4) {
          e.t -= 1;
          e.prev = e.from;
          e.from = e.to;
          this.arrive(e);
          if (e.dead) break;
          e.to = this.nextFor(e);
          if (e.to === e.from) { e.t = 0; break; }
        }
      }
      if (e.dead) continue;
      this.updatePosition(e);
      this.checkBlocking(e);
    }
  }

  arrive(e) {
    const tile = e.from;
    if (this.grid.type[tile] === 'exit') { this.leak(e); return; }
    if (e.type === 'worm' && !e.replicated && this.grid.type[tile] === 'node' && !this.blocked.has(tile)) {
      e.replicated = true;
      const c = this.spawn('worm', e.entry);
      c.from = e.prev ?? tile; c.to = tile; c.t = 0.62;
      c.replicated = true; c.clone = true; c.lane = -e.lane || 0.2;
      c.hp = c.maxHp = Math.round(c.maxHp * 0.55);
      this.updatePosition(c);
      this.emit('replicate', { id: e.id, clone: c.id, tile });
    }
  }

  // ------------------------------------------------------------ bosses
  setPhase(e, phase) {
    e.phase = phase;
    this.emit('phase', { id: e.id, boss: e.type, phase });
    this.stats.timeline.push({ t: this.time, kind: 'phase', boss: e.type, phase });
  }

  spawnNear(type, boss, n) {
    for (let k = 0; k < n; k++) {
      const c = this.spawn(type, boss.entry);
      c.from = boss.from; c.to = boss.to; c.t = Math.max(0, Math.min(0.98, boss.t - 0.1 - k * 0.14));
      c.lane = ((k % 3) - 1) * 0.24;
      c.replicated = true;
      if (type === 'worm') { c.hp = c.maxHp = Math.round(c.maxHp * 1.4); }
      this.updatePosition(c);
    }
    this.emit('summon', { id: boss.id, enemy: type, count: n, x: boss.x, z: boss.z });
  }

  /** Tiles ground enemies stand on now or will walk onto within `secs`. */
  tilesSoon(secs) {
    const soon = new Set();
    for (const o of this.enemies) {
      if (o.dead || o.flying) continue;
      let budget = o.speed * secs + (o.boss ? 0.5 : 0.7);
      let tile = o.to;
      soon.add(o.from); soon.add(o.to);
      budget -= 1 - (o.t || 0);
      const flow = o.boss ? null : this.flowFor(o);
      while (budget > 0) {
        const n = o.boss ? (o.path ? o.path[o.path.indexOf(tile) + 1] : null) : flow.next[tile];
        if (n == null || n < 0) break;
        tile = n; soon.add(tile); budget -= 1;
      }
    }
    return soon;
  }

  /** Tiles ahead on the boss path, then on every entry route, that could be cut safely. */
  chooseCut(e, length, warn = 2.6) {
    const soon = this.tilesSoon(warn);
    const own = new Set(e.path ? e.path.slice(Math.max(0, e.path.indexOf(e.from))) : routeFrom(this.flow, e.from));
    const usable = (t) => {
      // The mirage forges routes for everyone else, never across its own path.
      if (e.type === 'boss_mirage' && own.has(t)) return false;
      const tt = this.grid.type[t];
      if (tt !== 'link' && tt !== 'legacy' && !(tt === 'node' && length > 1)) return false;
      if (this.towerAt(t) || this.isolatorAt(t) || this.blocked.has(t)) return false;
      if (soon.has(t)) return false;
      if (this.enemies.some((o) => !o.dead && !o.flying && Math.hypot(o.x - this.tx(t), o.z - this.tz(t)) < 0.85)) return false;
      return true;
    };
    const bossPath = [...own];
    const candidates = [];
    const consider = (path, lo, hi, bonus) => {
      for (let i = lo; i <= Math.min(hi, path.length - length); i++) {
        const seg = path.slice(i, i + length);
        if (!seg.every(usable)) continue;
        const seal = this.checkSeal(seg, true);
        if (!seal.ok) continue;
        let affected = 0;
        for (const r of Object.values(this.routes)) if (seg.some((t) => r.includes(t))) affected++;
        if (seg.some((t) => bossPath.includes(t))) affected += 1.5;
        candidates.push({ seg, score: affected * 10 + bonus - i * 0.6 });
      }
    };
    consider(bossPath, 2, 6, 6);
    for (const r of Object.values(this.routes)) consider(r, 3, 12, 0);
    candidates.sort((a, b) => b.score - a.score);
    return candidates.length ? candidates[0].seg : null;
  }

  updateBoss(e, dt) {
    const ratio = e.hp / e.maxHp;
    e.abilityCd -= dt;
    if (e.type === 'boss_wankui') {
      const s = e.def.surge;
      if (e.phase === 1 && ratio < 0.6) { this.setPhase(e, 2); this.spawnNear('worm', e, 5); }
      if (e.phase === 2 && ratio < 0.3) { this.setPhase(e, 3); this.spawnNear('worm', e, 7); }
      if (e.pending) {
        e.pending.t -= dt;
        if (e.pending.t <= 0) {
          const node = e.pending.node;
          e.pending = null;
          e.lastAttack = this.time;
          if (node >= 0 && this.blocked.has(node)) {
            const tw = this.towerAt(node);
            const iso = this.isolatorAt(node);
            this.emit('surge', { id: e.id, tile: node, x: this.tx(node), z: this.tz(node), radius: 1.3 });
            if (tw) this.damageTower(tw, tw.maxHp * s.ratio + s.flat, { enemy: e, kind: 'surge' });
            else if (iso) this.damageIsolator(iso, 9999);
          } else {
            this.emit('surge', { id: e.id, tile: -1, x: e.x, z: e.z, radius: s.shockR });
            for (const tw of [...this.towers]) if (Math.hypot(tw.x - e.x, tw.z - e.z) <= s.shockR) this.damageTower(tw, s.shock, { enemy: e, kind: 'surge' });
          }
        }
      } else if (e.abilityCd <= 0) {
        e.abilityCd = s.interval;
        const nodes = [...this.towers.filter((t) => t.onNode).map((t) => t.tile), ...this.isolators.map((i) => i.tile)]
          .filter((t) => Math.hypot(this.tx(t) - e.x, this.tz(t) - e.z) <= s.range)
          .sort((a, b) => Math.hypot(this.tx(a) - e.x, this.tz(a) - e.z) - Math.hypot(this.tx(b) - e.x, this.tz(b) - e.z));
        const node = nodes[0] ?? -1;
        e.pending = { t: s.warn, node };
        this.emit('bossWarn', { id: e.id, kind: 'surge', tiles: node >= 0 ? [node] : [], x: e.x, z: e.z, radius: node >= 0 ? 1.3 : s.shockR, dur: s.warn });
      }
    } else if (e.type === 'boss_mirage') {
      const h = e.def.hole;
      if (e.phase === 1 && ratio < 0.5) { this.setPhase(e, 2); e.stormCd = 1.5; }
      if (e.abilityCd <= 0) {
        e.abilityCd = h.interval;
        const seg = this.chooseCut(e, 1, h.warn);
        if (seg) this.warnCut(seg, 'blackhole', h.warn, h.dur, e);
        else e.abilityCd = 2;
      }
      if (e.phase === 2) {
        e.stormCd -= dt;
        if (e.stormCd <= 0) {
          const st = e.def.storm;
          e.stormCd = st.interval;
          e.lastAttack = this.time;
          this.emit('storm', { id: e.id, x: e.x, z: e.z, radius: st.radius });
          for (const tw of [...this.towers]) {
            if (Math.hypot(tw.x - e.x, tw.z - e.z) <= st.radius) {
              if (tw.shield > 0) { tw.shield = 0; tw.shieldT = 0; this.emit('shieldBreak', { id: tw.id, tower: true, x: tw.x, z: tw.z }); }
              this.damageTower(tw, st.dmg, { enemy: e, kind: 'storm' });
            }
          }
          this.spawn('hotspot', e.entry);
          this.spawn('hotspot', Object.keys(this.grid.entries)[0]);
        }
      }
    } else if (e.type === 'boss_shadow') {
      if (e.phase === 1 && ratio < 0.66) { this.setPhase(e, 2); e.armor = true; e.spawnCd = 1; e.detectedT = 1.6; }
      if (e.phase === 2 && ratio < 0.33) { this.setPhase(e, 3); e.abilityCd = 1.5; }
      if (e.phase === 2) {
        e.spawnCd -= dt;
        if (e.spawnCd <= 0) { e.spawnCd = e.def.spawn.interval; this.spawnNear('trojan', e, e.def.spawn.count); }
      }
      if (e.phase === 3 && e.abilityCd <= 0) {
        const l = e.def.lock;
        e.abilityCd = l.interval;
        const seg = this.chooseCut(e, 2, l.warn) || this.chooseCut(e, 1, l.warn);
        if (seg) this.warnCut(seg, 'lock', l.warn, l.dur, e);
        else e.abilityCd = 2;
      }
    }
  }

  warnCut(tiles, kind, warn, dur, boss) {
    this.pendingHoles.push({ tiles, kind, t: warn, dur, boss: boss?.id ?? null });
    if (boss) boss.lastAttack = this.time;
    this.emit('bossWarn', { id: boss?.id, kind, tiles, dur: warn });
  }

  updateHazards(dt) {
    let changed = false;
    for (const p of [...this.pendingHoles]) {
      p.t -= dt;
      if (p.t > 0) continue;
      this.pendingHoles.splice(this.pendingHoles.indexOf(p), 1);
      const tiles = p.tiles;
      if (!this.checkSeal(tiles, true).ok) {
        // Something moved in: announce another safe stretch instead of sealing anyone.
        const boss = this.enemyById(p.boss);
        const other = boss ? this.chooseCut(boss, tiles.length, 1.4) : null;
        if (other) this.warnCut(other, p.kind, 1.4, p.dur, boss);
        continue;
      }
      this.holes.push({ id: this.nextId++, tiles, kind: p.kind, t: p.dur, dur: p.dur });
      this.emit('cut', { tiles, kind: p.kind });
      changed = true;
    }
    for (const h of [...this.holes]) {
      h.t -= dt;
      if (h.t <= 0) {
        this.holes.splice(this.holes.indexOf(h), 1);
        this.emit('mend', { tiles: h.tiles, kind: h.kind });
        changed = true;
      }
    }
    for (const d of [...this.downgrades]) {
      d.t -= dt;
      if (d.t <= 0) {
        this.downgrades.splice(this.downgrades.indexOf(d), 1);
        this.emit('downgradeEnd', { tiles: d.tiles });
        changed = true;
      }
    }
    if (changed) this.recompute('hazard');
    for (const iso of [...this.isolators]) {
      iso.t -= dt;
      if (iso.t <= 0) this.dropIsolator(iso, 'expired');
    }
  }

  // ------------------------------------------------------------ projectiles
  updateShots(dt) {
    const keep = [];
    const list = this.shots;
    this.shots = [];
    for (const s of list) {
      s.t += dt;
      if (s.target != null) {
        const e = this.enemyById(s.target);
        if (e) { s.tx = e.x; s.tz = e.z; s.ty = e.flying ? e.def.height : 0.2; }
        if (s.t >= s.dur) {
          if (e) {
            if (s.slow) { e.slowT = s.slowDur; e.slowF = e.boss ? s.slow * 0.4 : s.slow; }
            this.damageEnemy(e, s.dmg, { source: s.source, kind: s.kind });
          }
          this.emit('impact', { kind: s.kind, x: s.tx, z: s.tz, y: s.ty });
          continue;
        }
      } else {
        const tw = this.towerById(s.toTower);
        if (s.t >= s.dur) {
          this.emit('impact', { kind: s.kind, x: s.tx, z: s.tz, y: 0.8 });
          if (tw && tw.wreckT <= 0) {
            if (s.encrypt && !TOWERS[tw.type].encryptImmune && tw.shield <= 0) { tw.encT = s.encrypt; this.emit('encrypt', { id: tw.id }); }
            this.damageTower(tw, s.dmg, { enemy: this.enemyById(s.source), kind: 'ranged' });
          }
          continue;
        }
      }
      keep.push(s);
    }
    this.shots = keep.concat(this.shots);
  }

  // ------------------------------------------------------------ main step
  step(dt = STEP) {
    if (this.over) return;
    this.time += dt;
    this.updateWaves(dt);
    if (this.waveState !== 'prep' && this.mode !== 'demo') this.compute += (ECON.income + ECON.incomePerWave * this.waveIndex) * dt;
    for (const k of Object.keys(this.itemCd)) this.itemCd[k] = Math.max(0, this.itemCd[k] - dt);
    for (const [t, v] of this.nodeCd) {
      if (v - dt <= 0) this.nodeCd.delete(t);
      else this.nodeCd.set(t, v - dt);
    }
    this.updateHazards(dt);
    this.updateTowers(dt);
    this.updateLures(dt);
    this.updateEnemies(dt);
    this.updateShots(dt);
    if (this.enemies.some((e) => e.dead)) this.enemies = this.enemies.filter((e) => !e.dead);
  }
}

export function isSurgeWave(wave) {
  const entries = new Set(wave.map((w) => w[1]));
  const total = wave.reduce((a, w) => a + w[2], 0);
  return entries.size >= 3 && total >= 30;
}
