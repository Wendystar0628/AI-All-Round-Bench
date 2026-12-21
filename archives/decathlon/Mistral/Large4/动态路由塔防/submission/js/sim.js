// ============ 确定性战斗模拟核心（固定步长，不依赖真实时间） ============
import { MAPS, TOWERS, ENEMIES, BOSSES, ITEMS, WAVES, ECON } from './data.js';

export function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let _eid = 1, _tid = 1;
const OLD_COST = 2.2, OLD_SLOW = 0.55;
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

export class Sim {
  constructor(mapIdx, seed = 1) {
    this.mapIdx = mapIdx;
    this.mapDef = MAPS[mapIdx];
    const raw = this.mapDef.build();
    this.W = raw.W; this.H = raw.H;
    this.rng = mulberry32(seed * 7919 + 13);
    this.cells = [];
    for (let z = 0; z < this.H; z++) {
      const row = [];
      for (let x = 0; x < this.W; x++) {
        const t = raw.g[z][x];
        row.push({
          x, z, type: t,
          isolated: false, tempIso: null, reCd: 0,
          downgrade: 0, blackhole: 0, lock: 0,
          tower: null,
        });
      }
      this.cells.push(row);
    }
    this.entrances = []; this.exits = [];
    for (let z = 0; z < this.H; z++) for (let x = 0; x < this.W; x++) {
      const c = raw.g[z][x];
      if (c === 'A' || c === 'B' || c === 'C') this.entrances.push({ ch: c, x, z });
      if (c === 'X' || c === 'Y') this.exits.push({ ch: c, x, z });
    }
    this.time = 0; this.stepN = 0;
    this.power = ECON.startPower; this.intel = ECON.startIntel; this.core = ECON.startCore;
    this.waveIdx = -1; this.phase = 'ready'; this.readyT = 6; this.spawnQueue = [];
    this.enemies = []; this.towers = []; this.effects = []; this.events = [];
    this.routes = {}; this.routeFlash = [];
    this.itemCd = { isolator: 0, downgrade: 0, restore: 0 };
    this.holdT = 0; this.over = null; // 'won' | 'lost'
    this.stats = { kills: 0, leaked: 0, dmgDealt: 0, towersBuilt: 0, towersLost: 0, reroutes: 0, powerEarned: 0, intelEarned: 0, skills: 0, items: 0 };
    this.bossWarned = {};
    this.recomputeAll();
  }

  cell(x, z) { return (x >= 0 && x < this.W && z >= 0 && z < this.H) ? this.cells[z][x] : null; }
  isEntrance(c) { return 'ABC'.includes(c.type); }
  isExitC(c) { return 'XY'.includes(c.type); }
  isNode(c) { return c.type === 'N'; }
  isLinkish(c) { return c.type === '.' || c.type === 'o' || c.type === 'N' || this.isEntrance(c) || this.isExitC(c); }
  blockedForRoute(c) { return c.isolated || c.blackhole > 0 || c.lock > 0; }
  walkable(x, z) { const c = this.cell(x, z); return !!c && this.isLinkish(c) && !this.blockedForRoute(c); }
  cost(x, z) { const c = this.cell(x, z); return (c.type === 'o' || c.downgrade > 0) ? OLD_COST : 1; }

  // Dijkstra 到任意出口
  findPath(sx, sz, extraBlocked = null) {
    const key = (x, z) => x + ',' + z;
    const dist = new Map([[key(sx, sz), 0]]);
    const prev = new Map();
    const pq = [[0, sx, sz]];
    while (pq.length) {
      let bi = 0; for (let i = 1; i < pq.length; i++) if (pq[i][0] < pq[bi][0]) bi = i;
      const [d, x, z] = pq.splice(bi, 1)[0];
      if (d > (dist.get(key(x, z)) ?? Infinity)) continue;
      const c = this.cell(x, z);
      if (c && this.isExitC(c)) {
        const path = []; let cur = [x, z], k;
        while (cur) { path.unshift({ x: cur[0], z: cur[1] }); k = prev.get(key(cur[0], cur[1])); cur = k; }
        return path;
      }
      for (const [dx, dz] of DIRS) {
        const nx = x + dx, nz = z + dz, nc = this.cell(nx, nz);
        if (!nc || !this.isLinkish(nc) || this.blockedForRoute(nc)) continue;
        if (extraBlocked && extraBlocked.has(key(nx, nz))) continue;
        const nd = d + this.cost(nx, nz);
        if (nd < (dist.get(key(nx, nz)) ?? Infinity)) { dist.set(key(nx, nz), nd); prev.set(key(nx, nz), [x, z]); pq.push([nd, nx, nz]); }
      }
    }
    return null;
  }

  recomputeRoutes(extraBlocked = null) {
    const out = {};
    for (const e of this.entrances) out[e.ch] = this.findPath(e.x, e.z, extraBlocked);
    return out;
  }
  recomputeAll() {
    const old = this.routes;
    this.routes = this.recomputeRoutes();
    this._routeVer = (this._routeVer || 0) + 1;
    for (const ch in this.routes) {
      const a = old[ch] ? new Set(old[ch].map(p => p.x + ',' + p.z)) : null;
      const b = this.routes[ch] ? new Set(this.routes[ch].map(p => p.x + ',' + p.z)) : null;
      if (a && b) {
        let diff = 0;
        const changed = [];
        for (const k of a) if (!b.has(k)) { diff++; changed.push(k); }
        for (const k of b) if (!a.has(k)) { diff++; changed.push(k); }
        if (diff > 0) {
          this.routeFlash.push({ ch, t: 2.2 });
          this.effects.push({ kind: 'routeFlash', cells: changed, ch, t: 0, ttl: 1.4 });
        }
      }
    }
    // 场上地面敌人从当前位置重新寻路
    for (const e of this.enemies) {
      if (e.flying || e.mode === 'nodeAtk' || e.mode === 'lured') continue;
      const cx = Math.round(e.px), cz = Math.round(e.pz);
      const p = this.findPath(cx, cz);
      if (p && p.length > 1) {
        e.path = p; e.seg = 0; e.segT = 0;
        e.px = cx; e.pz = cz;
      }
    }
    this.stats.reroutes++;
  }

  // 预览隔离某节点: 返回 {ok, routes, reason}
  previewIsolate(x, z) {
    const c = this.cell(x, z);
    if (!c || !this.isNode(c)) return { ok: false, reason: '只能隔离交换节点' };
    if (c.isolated) return { ok: false, reason: '该节点已被隔离' };
    if (c.reCd > 0) return { ok: false, reason: `旁路直通后 ${c.reCd.toFixed(0)}s 内无法再次隔离` };
    const blocked = new Set([x + ',' + z]);
    const routes = this.recomputeRoutes(blocked);
    for (const e of this.entrances) {
      if (!routes[e.ch]) return { ok: false, reason: `会封死入口 ${e.ch}（${this.mapDef.entrances[e.ch].name}）的去路`, routes };
    }
    for (const en of this.enemies) {
      if (en.flying || en.mode === 'nodeAtk') continue;
      if (!this.findPath(Math.round(en.px), Math.round(en.pz), blocked))
        return { ok: false, reason: `会封死场上敌人（${ENEMIES[en.type].name}）的去路`, routes };
    }
    return { ok: true, routes };
  }

  costOf(res) { return res.power ? { power: res.power } : {}; }
  canAfford(cost) {
    if (cost.power && this.power < cost.power) return '算力不足';
    if (cost.intel && this.intel < cost.intel) return '情报不足';
    return null;
  }
  pay(cost) {
    if (cost.power) { this.power -= cost.power; }
    if (cost.intel) { this.intel -= cost.intel; }
  }

  deployTower(type, x, z, facing = 0) {
    const def = TOWERS[type];
    const c = this.cell(x, z);
    if (!c) return { ok: false, msg: '无效位置' };
    if (c.tower) return { ok: false, msg: '该位置已有设备' };
    const onNode = this.isNode(c);
    if (def.nodeOnly && !onNode) return { ok: false, msg: `${def.name}只能部署在交换节点` };
    if (def.linkOnly && (onNode || c.type === 'P' || c.type === '#')) return { ok: false, msg: `${def.name}只能部署在链路上` };
    if ((def.platform) && c.type !== 'P') return { ok: false, msg: `${def.name}只能部署在设备平台` };
    if (!def.nodeOnly && !def.linkOnly && !def.platform && !(this.isLinkish(c) && !onNode)) return { ok: false, msg: '无效位置' };
    const cost = onNode ? (def.nodeCost || def.cost) : def.cost;
    const poor = this.canAfford(cost);
    if (poor) return { ok: false, msg: poor };
    if (onNode) {
      const pv = this.previewIsolate(x, z);
      if (!pv.ok) return { ok: false, msg: pv.reason };
    }
    this.pay(cost);
    const t = {
      id: _tid++, type, def, x, z, cell: c, onNode,
      hp: def.hp, maxHp: def.hp, level: 1, branch: null,
      facing: facing || 0, atkCd: 0, skillCd: 0, encrypt: 0,
      blocked: [], lured: [],
    };
    c.tower = t;
    if (onNode) {
      c.isolated = true;
      c.isoBy = t;
      this.recomputeAll();
      this.events.push({ type: 'isolate', x, z, tower: t.id });
    }
    this.towers.push(t);
    this.stats.towersBuilt++;
    this.effects.push({ kind: 'deploy', x, z, t: 0, ttl: 0.8 });
    this.events.push({ type: 'deploy', x, z, tt: type });
    return { ok: true, tower: t };
  }

  sellTower(t) {
    const c = t.cell;
    const refund = Math.floor((t.def.cost.power || 0) * ECON.sellRate) + Math.floor((t.level > 1 ? t.def.upCost.power || 0 : 0) * ECON.sellRate);
    this.power += refund; this.stats.powerEarned += refund;
    this.removeTower(t);
    this.events.push({ type: 'sell', x: t.x, z: t.z });
    return refund;
  }
  removeTower(t) {
    t.hp = -1;
    const c = t.cell;
    if (c) {
      c.tower = null;
      if (c.isoBy === t) {
        c.isolated = false; c.isoBy = null; c.reCd = 6;
        this.recomputeAll();
        this.events.push({ type: 'unisolate', x: t.x, z: t.z, bypass: true });
      }
    }
    for (const e of this.enemies) { if (e.blocker === t) { e.mode = 'move'; e.blocker = null; } if (e.nodeTarget === t) { e.mode = 'move'; e.nodeTarget = null; } }
    this.towers = this.towers.filter(o => o !== t);
    this.effects.push({ kind: 'boom', x: t.x, z: t.z, t: 0, ttl: 0.7, small: true });
  }
  damageTower(t, dmg, opts = {}) {
    if (t.hp <= 0) return;
    t.hp -= dmg;
    this.effects.push({ kind: 'hitTower', x: t.x, z: t.z, t: 0, ttl: 0.4 });
    if (opts.encrypt && t.type !== 'honeypot') t.encrypt = Math.max(t.encrypt, opts.encryptDur || 5);
    if (t.hp <= 0) {
      this.stats.towersLost++;
      this.events.push({ type: 'towerDown', x: t.x, z: t.z, tt: t.type });
      this.removeTower(t);
    }
  }
  healTower(t, amt) { t.hp = Math.min(t.maxHp, t.hp + amt); }

  upgradeTower(t) {
    if (t.level >= 2) return { ok: false, msg: '已满级' };
    const def = t.def;
    const cost = def.upCost;
    const poor = this.canAfford(cost);
    if (poor) return { ok: false, msg: poor };
    if (def.branches && !t.branch) return { ok: false, msg: '请先选择升级分支', needBranch: true };
    this.pay(cost);
    t.level = 2;
    const up = def.up || {};
    t.maxHp = up.hp || t.maxHp; t.hp = t.maxHp;
    this.effects.push({ kind: 'upgrade', x: t.x, z: t.z, t: 0, ttl: 1 });
    this.events.push({ type: 'upgrade', x: t.x, z: t.z });
    return { ok: true };
  }
  chooseBranch(t, bi) {
    const def = t.def;
    if (!def.branches) return { ok: false, msg: '该塔没有分支' };
    if (t.branch) return { ok: false, msg: '已选择分支' };
    const cost = { intel: 8 };
    if (this.intel < cost.intel) return { ok: false, msg: '情报不足' };
    this.intel -= cost.intel;
    t.branch = def.branches[bi].id;
    const fx = def.branches[bi].fx;
    if (fx.hp) { t.maxHp = fx.hp; t.hp = fx.hp; }
    if (fx.attract) t.attract = fx.attract;
    if (fx.skillDur) t.skillDur = fx.skillDur;
    if (fx.skillCd) t.skillCdMax = fx.skillCd;
    if (fx.dmg) t.branchDmg = fx.dmg;
    if (fx.pierce) t.pierce = fx.pierce;
    if (fx.slow) { t.slowF = fx.slow; t.slowDur = fx.slowDur; }
    this.events.push({ type: 'branch', x: t.x, z: t.z, branch: t.branch });
    return { ok: true };
  }
  useSkill(t) {
    if (t.encrypt > 0) return { ok: false, msg: '设备被加密，无法释放技能' };
    const def = t.def;
    if (!def.skill) return { ok: false, msg: '该设备没有主动技能' };
    const cdMax = t.skillCdMax || def.skill.cd;
    if (t.skillCd > 0) return { ok: false, msg: `技能冷却中 ${t.skillCd.toFixed(0)}s` };
    t.skillCd = cdMax;
    this.stats.skills++;
    if (t.type === 'honeypot') {
      const dur = t.skillDur || def.skill.dur;
      for (const e of this.enemies) if (e.lureTarget === t) { e.trapped = dur; }
      this.effects.push({ kind: 'trap', x: t.x, z: t.z, t: 0, ttl: dur });
      this.events.push({ type: 'skill', tt: 'trap', x: t.x, z: t.z });
    } else if (t.type === 'fixer') {
      const r = def.skill.range;
      for (const o of this.towers) {
        if (o === t) continue;
        const d = Math.hypot(o.x - t.x, o.z - t.z);
        if (d <= r) { o.shield = (o.shield || 0) + def.skill.shield; o.encrypt = 0; }
      }
      this.effects.push({ kind: 'failover', x: t.x, z: t.z, t: 0, ttl: 1.2, range: r });
      this.events.push({ type: 'skill', tt: 'failover', x: t.x, z: t.z });
    }
    return { ok: true };
  }

  useItem(itemId, x, z) {
    const def = ITEMS[itemId];
    if ((this.itemCd[itemId] || 0) > 0) return { ok: false, msg: '冷却中' };
    const poor = this.canAfford(def.cost);
    if (poor) return { ok: false, msg: poor };
    const c = this.cell(x, z);
    if (itemId === 'isolator') {
      if (!c || !this.isNode(c)) return { ok: false, msg: '目标必须是交换节点' };
      if (c.isolated) return { ok: false, msg: '该节点已被隔离' };
      if (c.reCd > 0) return { ok: false, msg: '旁路直通冷却中，无法隔离' };
      const pv = this.previewIsolate(x, z);
      if (!pv.ok) return { ok: false, msg: pv.reason };
      this.pay(def.cost);
      c.isolated = true;
      c.tempIso = { hp: def.hp, maxHp: def.hp, dur: def.dur, item: true };
      c.isoBy = null;
      this.itemCd.isolator = def.cd;
      this.recomputeAll();
      this.stats.items++;
      this.events.push({ type: 'isolate', x, z, temp: true });
      this.effects.push({ kind: 'isolateFx', x, z, t: 0, ttl: 1 });
      return { ok: true };
    }
    if (itemId === 'downgrade') {
      if (!c || !this.isLinkish(c)) return { ok: false, msg: '目标必须是链路' };
      this.pay(def.cost);
      let n = 0;
      for (let dz = -def.range; dz <= def.range; dz++) for (let dx = -def.range; dx <= def.range; dx++) {
        const cc = this.cell(x + dx, z + dz);
        if (cc && this.isLinkish(cc) && Math.hypot(dx, dz) <= def.range + 0.4 && cc.type !== 'N') {
          cc.downgrade = def.dur; n++;
          this.effects.push({ kind: 'downgradeFx', x: cc.x, z: cc.z, t: 0, ttl: 1 });
        }
      }
      this.itemCd.downgrade = def.cd;
      this.recomputeAll();
      this.stats.items++;
      this.events.push({ type: 'downgrade', x, z });
      return { ok: true, n };
    }
    if (itemId === 'restore') {
      if (!c || !c.tower) return { ok: false, msg: '目标必须是一座塔' };
      this.pay(def.cost);
      const t = c.tower;
      this.healTower(t, t.maxHp * def.heal);
      t.encrypt = 0;
      this.itemCd.restore = def.cd;
      this.stats.items++;
      this.effects.push({ kind: 'heal', x, z, t: 0, ttl: 1.2 });
      this.events.push({ type: 'restore', x, z });
      return { ok: true };
    }
    return { ok: false, msg: '?' };
  }

  spawnEnemy(type, entCh) {
    const def = ENEMIES[type] || BOSSES[type];
    const ent = this.entrances.find(e => e.ch === entCh);
    const path = this.routes[entCh] || this.findPath(ent.x, ent.z);
    const e = {
      id: _eid++, type, def, boss: !!def.boss,
      entrance: entCh,
      hp: def.hp, maxHp: def.hp,
      px: ent.x, pz: ent.z, path: path ? path.slice() : [{ x: ent.x, z: ent.z }],
      seg: 0, segT: 0, progress: 0,
      speed: def.speed, flying: !!def.flying,
      revealed: !def.stealth, shield: 0, shieldMax: 0,
      slowF: 0, slowT: 0, trapped: 0, armor: 0,
      mode: 'move', blocker: null, lureTarget: null, nodeTarget: null, nodeCell: null,
      atkCd: 0, skillCd: 0, scanT: 0, noRep: false,
      phase: 0, dead: false, leaked: false,
      airFrom: null, airTo: null, airT: 0,
    };
    if (e.flying) {
      const ex = this.exits[0];
      e.airFrom = { x: ent.x, z: ent.z }; e.airTo = { x: ex.x, z: ex.z };
      e.airT = 0;
    }
    this.enemies.push(e);
    this.events.push({ type: 'spawn', e: e.id, tt: type, ch: entCh, boss: e.boss });
    return e;
  }

  startNextWave() {
    if (this.waveIdx >= WAVES[this.mapDef.id].length - 1) return false;
    this.waveIdx++;
    this.phase = 'wave';
    this._wt = this.time;
    const groups = WAVES[this.mapDef.id][this.waveIdx];
    this.spawnQueue = [];
    for (const g of groups) {
      for (let i = 0; i < g.n; i++) this.spawnQueue.push({ t: (g.delay || 0) + i * (g.gap || 1), type: g.t, e: g.e });
    }
    this.spawnQueue.sort((a, b) => a.t - b.t);
    this.events.push({ type: 'wave', n: this.waveIdx + 1, total: WAVES[this.mapDef.id].length, boss: groups.some(g => (ENEMIES[g.t] || BOSSES[g.t]).boss) });
    return true;
  }

  // ---- 主步进 ----
  step(dt) {
    if (this.over) return;
    this.stepN++; this.time += dt;
    this.events = [];
    // 资源
    this.power += ECON.powerPerSec * dt; this.stats.powerEarned += ECON.powerPerSec * dt;
    for (const k in this.itemCd) this.itemCd[k] = Math.max(0, this.itemCd[k] - dt);
    // 节点计时
    for (const row of this.cells) for (const c of row) {
      if (c.reCd > 0) c.reCd = Math.max(0, c.reCd - dt);
      if (c.downgrade > 0) { c.downgrade -= dt; if (c.downgrade <= 0) { c.downgrade = 0; this.recomputeAll(); } }
      if (c.blackhole > 0) { c.blackhole -= dt; if (c.blackhole <= 0) { c.blackhole = 0; this.recomputeAll(); this.events.push({ type: 'bhEnd', x: c.x, z: c.z }); } }
      if (c.lock > 0) { c.lock -= dt; if (c.lock <= 0) { c.lock = 0; this.recomputeAll(); this.events.push({ type: 'lockEnd', x: c.x, z: c.z }); } }
      if (c.tempIso) {
        c.tempIso.dur -= dt;
        if (c.tempIso.dur <= 0) {
          c.tempIso = null; c.isolated = false; c.reCd = 6;
          this.recomputeAll();
          this.events.push({ type: 'unisolate', x: c.x, z: c.z, expired: true });
        }
      }
    }
    // 波次
    if (this.phase === 'ready') {
      this.readyT -= dt;
      if (this.readyT <= 0) this.startNextWave();
    } else if (this.phase === 'wave') {
      const wc = this.waveClock();
      for (let i = this.spawnQueue.length - 1; i >= 0; i--) {
        const s = this.spawnQueue[i];
        if (s.t <= wc) { this.spawnEnemy(s.type, s.e); this.spawnQueue.splice(i, 1); }
      }
      if (!this.spawnQueue.length && !this.enemies.length) {
        this.phase = 'ready'; this.readyT = 8;
        this.intel += ECON.waveIntel; this.stats.intelEarned += ECON.waveIntel;
        this.events.push({ type: 'waveClear', n: this.waveIdx + 1 });
        if (this.waveIdx >= WAVES[this.mapDef.id].length - 1) { this.over = 'won'; this.events.push({ type: 'win' }); }
      }
    }
    // 情报：交战中守住隔离节点
    this.holdT += dt;
    if (this.holdT >= ECON.holdIntelInterval) {
      this.holdT = 0;
      let n = 0;
      for (const row of this.cells) for (const c of row) if (c.isolated && (c.isoBy || c.tempIso)) n++;
      if (n > 0 && this.enemies.length > 0) { this.intel += n * ECON.holdIntelPerNode; this.stats.intelEarned += n; }
    }
    // 塔
    for (const t of this.towers.slice()) this.updateTower(t, dt);
    // 敌人
    for (const e of this.enemies.slice()) { if (!e.dead) this.updateEnemy(e, dt); else e.deadT -= dt; }
    this.enemies = this.enemies.filter(e => !(e.dead && e.deadT <= 0) && !e.leaked);
    // 特效与延迟事件
    for (const f of this.effects) f.t += dt;
    processDelayed(this);
    this.effects = this.effects.filter(f => f.t < f.ttl);
    for (const r of this.routeFlash) r.t -= dt;
    this.routeFlash = this.routeFlash.filter(r => r.t > 0);
  }
  waveClock() { if (this._wt === undefined) this._wt = this.time; return this.time - this._wt; }

  updateTower(t, dt) {
    if (t.encrypt > 0) { t.encrypt -= dt; return; }
    if (t.atkCd > 0) t.atkCd -= dt;
    if (t.skillCd > 0) t.skillCd -= dt;
    const def = t.def;
    if (t.type === 'firewall') {
      if (t.onNode) {
        // 拦截相邻链路上的敌人
        for (const e of this.enemies) {
          if (e.dead || e.flying || e.mode !== 'move' && e.mode !== 'lured') continue;
          const cx = Math.round(e.px), cz = Math.round(e.pz);
          if (Math.abs(cx - t.x) + Math.abs(cz - t.z) === 1 && !t.blocked.includes(e)) {
            t.blocked.push(e); e.mode = 'blocked'; e.blocker = t;
          }
        }
      }
      // 还击被阻挡的敌人
      const targets = t.blocked.filter(e => !e.dead);
      if (targets.length && t.atkCd <= 0) {
        t.atkCd = t.onNode ? def.node.rate : def.link.rate;
        const dmg = t.level >= 2 ? (t.onNode ? def.up.node.dmg : def.up.link.dmg) : (t.onNode ? def.node.dmg : def.link.dmg);
        for (const e of targets) this.damageEnemy(e, dmg, t);
        this.effects.push({ kind: 'shoot', x: t.x, z: t.z, tx: targets[0].px, tz: targets[0].pz, t: 0, ttl: 0.25, c: 0xff8855 });
      }
      // 清理
      t.blocked = t.blocked.filter(e => !e.dead && e.mode === 'blocked' && e.blocker === t);
      if (t.onNode) {
        const cap = 99;
        if (t.blocked.length > cap) { const e = t.blocked.shift(); e.mode = 'move'; e.blocker = null; }
      }
    } else if (t.type === 'interceptor') {
      // 扇形范围目标: 离出口最近(progress最大), 可见(非潜伏), 地面/飞行皆可
      const range = def.range, arc = (def.arc * Math.PI / 180) / 2;
      let best = null;
      for (const e of this.enemies) {
        if (e.dead) continue;
        if (e.def.stealth && !e.revealed) continue;
        const dx = e.px - t.x, dz = e.pz - t.z;
        const d = Math.hypot(dx, dz);
        if (d > range) continue;
        const ang = Math.atan2(dz, dx);
        let da = Math.abs(((ang - t.facing + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
        if (da > arc && d > 1.2) continue;
        if (!best || e.progress > best.progress) best = e;
      }
      if (best && t.atkCd <= 0) {
        t.atkCd = def.rate;
        const dmg = t.level >= 2 ? (t.branchDmg || def.dmg) : def.dmg;
        this.fireInterceptor(t, best, dmg);
      }
      t.barrelAng = t.facing;
    } else if (t.type === 'sandbox') {
      // 检测显形
      for (const e of this.enemies) {
        if (e.dead || !e.def.stealth || e.revealed) continue;
        if (Math.hypot(e.px - t.x, e.pz - t.z) <= (t.level >= 2 ? def.up.detect : def.detect)) {
          e.revealed = true;
          this.effects.push({ kind: 'reveal', x: e.px, z: e.pz, t: 0, ttl: 0.8 });
          this.events.push({ type: 'reveal', tt: e.type });
        }
      }
      if (t.atkCd <= 0) {
        const range = t.level >= 2 ? def.up.range : def.range;
        const dmg = t.level >= 2 ? def.up.dmg : def.dmg;
        const rate = t.level >= 2 ? def.up.rate : def.rate;
        const targets = this.enemies.filter(e => !e.dead && !e.flying && Math.hypot(e.px - t.x, e.pz - t.z) <= range);
        if (targets.length) {
          t.atkCd = rate;
          for (const e of targets) this.damageEnemy(e, dmg, t);
          this.effects.push({ kind: 'aoe', x: t.x, z: t.z, t: 0, ttl: 0.45, range });
        }
      }
    } else if (t.type === 'fixer') {
      const range = t.level >= 2 ? def.up.range : def.range;
      const heal = t.level >= 2 ? def.up.heal : def.heal;
      for (const o of this.towers) {
        if (o === t || o.hp >= o.maxHp) continue;
        if (Math.hypot(o.x - t.x, o.z - t.z) <= range) {
          this.healTower(o, heal * dt);
        }
      }
      if (this.rng() < dt * 2) this.effects.push({ kind: 'healTick', x: t.x, z: t.z, t: 0, ttl: 0.5, range });
    } else if (t.type === 'honeypot') {
      const attract = t.attract || def.attract;
      for (const e of this.enemies) {
        if (e.dead || e.flying) continue;
        if (e.def.id !== 'worm' && e.def.id !== 'flood' && e.def.id !== 'ransom' && !e.boss) continue;
        if (e.mode === 'lured' || e.mode === 'blocked' || e.mode === 'nodeAtk') {
          if (Math.hypot(e.px - t.x, e.pz - t.z) <= attract) {
            if (e.mode === 'blocked' && e.blocker) { const b = e.blocker; b.blocked = b.blocked.filter(x => x !== e); }
            if (e.mode === 'nodeAtk' && e.nodeTarget) { /* 离开节点冲击 */ }
            e.mode = 'lured'; e.lureTarget = t; e.blocker = null; e.nodeTarget = null;
          }
        }
      }
    }
  }

  fireInterceptor(t, target, dmg) {
    const def = t.def;
    if (t.pierce) {
      // 贯穿: 沿弹道方向最多3个敌人
      const ang = Math.atan2(target.pz - t.z, target.px - t.x);
      const hits = this.enemies.filter(e => {
        if (e.dead || (e.def.stealth && !e.revealed)) return false;
        const dx = e.px - t.x, dz = e.pz - t.z;
        const d = Math.hypot(dx, dz);
        if (d > def.range) return false;
        const da = Math.abs(((Math.atan2(dz, dx) - ang + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
        return da < 0.18;
      }).sort((a, b) => {
        const da = Math.hypot(a.px - t.x, a.pz - t.z), db = Math.hypot(b.px - t.x, b.pz - t.z);
        return da - db;
      }).slice(0, t.pierce);
      for (const e of hits) this.damageEnemy(e, dmg, t);
      this.effects.push({ kind: 'pierce', x: t.x, z: t.z, ang, t: 0, ttl: 0.3, range: def.range });
    } else {
      this.damageEnemy(target, dmg, t);
      if (t.slowF) { target.slowF = Math.max(target.slowF, t.slowF); target.slowT = t.slowDur; }
      this.effects.push({ kind: 'shoot', x: t.x, z: t.z, tx: target.px, tz: target.pz, t: 0, ttl: 0.25, c: 0x66e0ff });
    }
  }

  damageEnemy(e, dmg, src) {
    if (e.dead) return;
    let d = dmg * (1 - (e.armor || 0));
    if (e.shield > 0) {
      const absorbed = Math.min(e.shield, d);
      e.shield -= absorbed; d -= absorbed;
      if (e.shield <= 0) { e.shield = 0; this.effects.push({ kind: 'shieldBreak', x: e.px, z: e.pz, t: 0, ttl: 0.5 }); }
    }
    e.hp -= d;
    this.stats.dmgDealt += d;
    this.effects.push({ kind: 'hit', x: e.px, z: e.pz, t: 0, ttl: 0.3 });
    if (e.hp <= 0) this.killEnemy(e, src);
  }
  killEnemy(e, src) {
    if (e.dead) return;
    e.dead = true;
    e.deadT = 0.55;
    this.stats.kills++;
    this.power += e.def.reward; this.stats.powerEarned += e.def.reward;
    if (e.def.intel) { this.intel += e.def.intel; this.stats.intelEarned += e.def.intel; }
    this.effects.push({ kind: 'boom', x: e.px, z: e.pz, t: 0, ttl: 0.6, boss: e.boss });
    this.events.push({ type: 'die', tt: e.type, x: e.px, z: e.pz, boss: e.boss });
    if (e.def.stealth && !e.revealed && e.def.payload) {
      // 木马未显形被消灭: 释放载荷
      for (const t of this.towers) {
        if (Math.hypot(t.x - e.px, t.z - e.pz) <= e.def.payload.range) this.damageTower(t, e.def.payload.dmg, {});
      }
      this.effects.push({ kind: 'payload', x: e.px, z: e.pz, t: 0, ttl: 0.7, range: e.def.payload.range });
      this.events.push({ type: 'payload', x: e.px, z: e.pz });
    }
    if (e.blocker) { const b = e.blocker; b.blocked = (b.blocked || []).filter(x => x !== e); }
  }

  updateEnemy(e, dt) {
    if (e.dead) return;
    if (e.trapped > 0) { e.trapped -= dt; return; }
    if (e.slowT > 0) { e.slowT -= dt; if (e.slowT <= 0) e.slowF = 0; }
    if (e.atkCd > 0) e.atkCd -= dt;
    if (e.skillCd > 0) e.skillCd -= dt;
    // Boss 阶段
    if (e.boss) this.updateBoss(e, dt);
    // 飞行单位: 直飞出口
    if (e.flying) {
      e.airT += dt * e.speed / Math.hypot(e.airTo.x - e.airFrom.x, e.airTo.z - e.airFrom.z);
      if (e.airT >= 1) { this.leak(e); return; }
      e.px = e.airFrom.x + (e.airTo.x - e.airFrom.x) * e.airT;
      e.pz = e.airFrom.z + (e.airTo.z - e.airFrom.z) * e.airT;
      e.progress = e.airT * 100;
      return;
    }
    // 模式: 攻击塔
    if (e.mode === 'blocked' || e.mode === 'lured' || e.mode === 'nodeAtk') {
      const target = e.mode === 'blocked' ? e.blocker : e.mode === 'lured' ? e.lureTarget : e.nodeTarget;
      if (!target || target.hp <= 0 || !this.towers.includes(target)) { e.mode = 'move'; e.blocker = e.lureTarget = e.nodeTarget = null; return; }
      const d = Math.hypot(target.x - e.px, target.z - e.pz);
      if (e.mode === 'lured' && d > 1.3) {
        // 走向蜜罐
        this.moveToward(e, target.x, target.z, dt);
      } else if (e.atkCd <= 0) {
        e.atkCd = e.def.melee ? e.def.melee.rate : 1;
        const dmg = e.mode === 'nodeAtk' ? (e.def.nodeHit ? e.def.nodeHit.dmg : 40) : (e.def.melee ? e.def.melee.dmg : 12);
        this.damageTower(target, dmg, { encrypt: e.type === 'ransom' ? 5 : 0, encryptDur: 5 });
        this.effects.push({ kind: 'melee', x: e.px, z: e.pz, tx: target.x, tz: target.z, t: 0, ttl: 0.3 });
        this.events.push({ type: 'atkTower', x: target.x, z: target.z, from: e.px, fromZ: e.pz });
      }
      // 勒索者在移动中也会远程攻击
      if (e.def.ranged) this.ransomAttack(e, dt);
      return;
    }
    // 洪泛团: 寻找附近被隔离节点冲击
    if (e.type === 'flood' || e.boss) {
      e.scanT -= dt;
      if (e.scanT <= 0) {
        e.scanT = 0.5;
        let best = null, bd = 7;
        for (const row of this.cells) for (const c of row) {
          if (!c.isolated || !(c.isoBy || c.tempIso)) continue;
          const d = Math.hypot(c.x - e.px, c.z - e.pz);
          if (d < bd) { bd = d; best = c; }
        }
        if (best) {
          // 找节点旁可通行格
          let stand = null;
          for (const [dx, dz] of DIRS) if (this.walkable(best.x + dx, best.z + dz)) { stand = { x: best.x + dx, z: best.z + dz }; break; }
          if (stand) {
            e.mode = 'nodeAtk'; e.nodeCell = best;
            e.nodeTarget = best.isoBy || null;
            e.nodeTemp = best.tempIso || null;
            e.stand = stand;
            this.events.push({ type: 'nodeAtk', x: best.x, z: best.z, by: e.id });
          }
        }
      }
      if (e.mode === 'nodeAtk') {
        const c = e.nodeCell;
        if (!c || !c.isolated) { e.mode = 'move'; return; }
        // 走到节点旁
        if (Math.round(e.px) !== e.stand.x || Math.round(e.pz) !== e.stand.z) {
          const p = this.findPath(Math.round(e.px), Math.round(e.pz));
          this.moveToward(e, e.stand.x, e.stand.z, dt);
        }
        if (e.atkCd <= 0 && (Math.abs(Math.round(e.px) - e.stand.x) + Math.abs(Math.round(e.pz) - e.stand.z) <= 1)) {
          e.atkCd = e.def.nodeHit ? e.def.nodeHit.rate : 1.5;
          const dmg = e.def.nodeHit ? e.def.nodeHit.dmg : 40;
          if (c.isoBy) this.damageTower(c.isoBy, dmg, {});
          else if (c.tempIso) {
            c.tempIso.hp -= dmg;
            this.effects.push({ kind: 'hitTower', x: c.x, z: c.z, t: 0, ttl: 0.4 });
            if (c.tempIso.hp <= 0) {
              c.tempIso = null; c.isolated = false; c.reCd = 6;
              this.recomputeAll();
              this.events.push({ type: 'isoDestroyed', x: c.x, z: c.z });
            }
          }
          this.effects.push({ kind: 'melee', x: e.px, z: e.pz, tx: c.x, tz: c.z, t: 0, ttl: 0.35, big: true });
          this.events.push({ type: 'atkTower', x: c.x, z: c.z, from: e.px, fromZ: e.pz, node: true });
        }
        if (e.def.ranged) this.ransomAttack(e, dt);
        return;
      }
    }
    // 移动
    if (!e.path || e.seg >= e.path.length - 1) { this.leak(e); return; }
    const to = e.path[e.seg + 1];
    let sp = e.speed * (e.slowF > 0 ? (1 - e.slowF) : 1);
    const tc = this.cell(to.x, to.z);
    if (tc && (tc.type === 'o' || tc.downgrade > 0)) {
      sp *= OLD_SLOW;
      if (e.def.stealth && !e.revealed) { e.revealed = true; this.effects.push({ kind: 'reveal', x: e.px, z: e.pz, t: 0, ttl: 0.8 }); this.events.push({ type: 'reveal', tt: e.type }); }
    }
    e.segT += sp * dt;
    e.progress = e.seg + e.segT;
    while (e.segT >= 1 && e.seg < e.path.length - 1) {
      e.segT -= 1; e.seg++;
      const c = e.path[e.seg];
      const cc = this.cell(c.x, c.z);
      // 阻挡检查: 进入新格时
      if (cc && !cc.isolated) {
        let blocker = null;
        if (cc.tower && cc.tower.type === 'firewall' && !cc.tower.onNode) {
          const cap = cc.tower.level >= 2 ? TOWERS.firewall.up.link.capacity : TOWERS.firewall.link.capacity;
          if (cc.tower.blocked.length < cap) blocker = cc.tower;
        }
        if (!blocker) {
          for (const [dx, dz] of DIRS) {
            const nc = this.cell(c.x + dx, c.z + dz);
            if (nc && nc.isolated && nc.isoBy && nc.isoBy.type === 'firewall' && nc.isoBy.blocked.length < 99) { blocker = nc.isoBy; break; }
          }
        }
        if (blocker) {
          e.segT = 0.999; // 停在格子边缘
          e.mode = 'blocked'; e.blocker = blocker;
          blocker.blocked.push(e);
          if (e.def.stealth && !e.revealed) { e.revealed = true; this.events.push({ type: 'reveal', tt: e.type }); }
          break;
        }
      }
      // 蠕虫复制
      if (e.type === 'worm' && !e.noRep && cc && cc.type === 'N' && !cc.isolated) {
        e.noRep = true;
        const copy = this.spawnEnemy('worm', e.entrance);
        copy.noRep = true;
        copy.path = e.path.slice(); copy.seg = e.seg; copy.segT = 0;
        copy.px = c.x; copy.pz = c.z;
        this.events.push({ type: 'replicate', x: c.x, z: c.z });
      }
    }
    const a = e.path[e.seg], b = e.path[Math.min(e.seg + 1, e.path.length - 1)];
    e.px = a.x + (b.x - a.x) * Math.min(1, e.segT);
    e.pz = a.z + (b.z - a.z) * Math.min(1, e.segT);
    if (e.seg >= e.path.length - 1 && e.segT >= 1) this.leak(e);
    // 勒索者远程攻击
    if (e.def.ranged) this.ransomAttack(e, dt);
    // 加壳器护盾光环
    if (e.def.aura && this.rng() < dt * 2) {
      for (const o of this.enemies) {
        if (o === e || o.dead || o.flying) continue;
        if (Math.hypot(o.px - e.px, o.pz - e.pz) <= e.def.aura.range) o.shield = Math.max(o.shield, e.def.aura.shield);
      }
    }
  }

  moveToward(e, tx, tz, dt) {
    const dx = tx - e.px, dz = tz - e.pz;
    const d = Math.hypot(dx, dz);
    if (d < 0.01) return;
    const sp = e.speed * (e.slowF > 0 ? (1 - e.slowF) : 1) * dt;
    e.px += dx / d * Math.min(sp, d);
    e.pz += dz / d * Math.min(sp, d);
    e.progress = Math.max(0, e.progress - 0.1);
  }

  ransomAttack(e, dt) {
    if (e.atkCd > 0) return;
    const r = e.def.ranged;
    // 优先蜜罐
    let best = null, bd = r.range;
    const cands = this.towers.filter(t => Math.hypot(t.x - e.px, t.z - e.pz) <= r.range);
    const honeys = cands.filter(t => t.type === 'honeypot');
    if (honeys.length) best = honeys[0];
    else if (cands.length) best = cands.reduce((a, b) => (Math.hypot(a.x - e.px, a.z - e.pz) < Math.hypot(b.x - e.px, b.z - e.pz) ? a : b));
    if (best) {
      e.atkCd = r.rate;
      this.damageTower(best, r.dmg, { encrypt: best.type !== 'honeypot', encryptDur: e.def.encrypt });
      this.effects.push({ kind: 'ransom', x: e.px, z: e.pz, tx: best.x, tz: best.z, t: 0, ttl: 0.35 });
      this.events.push({ type: 'atkTower', x: best.x, z: best.z, from: e.px, fromZ: e.pz, ranged: true });
    }
  }

  leak(e) {
    if (e.leaked || e.dead) return;
    e.leaked = true;
    this.core -= e.def.dmg;
    this.stats.leaked++;
    this.events.push({ type: 'leak', tt: e.type, dmg: e.def.dmg, boss: e.boss });
    this.effects.push({ kind: 'leak', x: e.px, z: e.pz, t: 0, ttl: 1, boss: e.boss });
    if (this.core <= 0) { this.core = 0; this.over = 'lost'; this.events.push({ type: 'lose' }); }
  }

  updateBoss(e, dt) {
    const def = BOSSES[e.type];
    if (e.type === 'boss1') {
      // 洪峰: 冲击被隔离节点
      if (e.skillCd <= 0) {
        let best = null, bd = 12;
        for (const row of this.cells) for (const c of row) {
          if (c.isolated && (c.isoBy || c.tempIso)) {
            const d = Math.hypot(c.x - e.px, c.z - e.pz);
            if (d < bd) { bd = d; best = c; }
          }
        }
        if (best) {
          e.skillCd = def.skill.cd;
          this.events.push({ type: 'bossSkill', name: def.skill.name, x: best.x, z: best.z, boss: e.type });
          this.effects.push({ kind: 'telegraph', x: best.x, z: best.z, t: 0, ttl: 1.2 });
          // 延迟生效用效果模拟: 直接重创
          setTimeout0(this, () => {
            if (best.isolated) {
              if (best.isoBy) this.damageTower(best.isoBy, 260, {});
              else if (best.tempIso) {
                best.tempIso.hp -= 400;
                if (best.tempIso.hp <= 0) {
                  best.tempIso = null; best.isolated = false; best.reCd = 6;
                  this.recomputeAll();
                  this.events.push({ type: 'isoDestroyed', x: best.x, z: best.z, boss: true });
                }
              }
              for (const t of this.towers) if (Math.hypot(t.x - best.x, t.z - best.z) <= 2) this.damageTower(t, 40, {});
              this.effects.push({ kind: 'floodPeak', x: best.x, z: best.z, t: 0, ttl: 1 });
            }
          }, 1.2);
        } else e.skillCd = 2;
      }
      // 血量阶段召唤蠕虫
      for (const th of def.summon.at) {
        if (e.hp / e.maxHp <= th && !this.bossWarned[e.id + ':' + th]) {
          this.bossWarned[e.id + ':' + th] = true;
          for (let i = 0; i < def.summon.n; i++) {
            const c = this.spawnEnemy(def.summon.type, e.entrance);
            c.noRep = true;
            c.path = e.path.slice(); c.seg = Math.min(e.seg, e.path.length - 1); c.segT = 0;
            c.px = e.px; c.pz = e.pz;
          }
          this.events.push({ type: 'summon', boss: e.type, n: def.summon.n });
        }
      }
    } else if (e.type === 'boss2') {
      if (e.skillCd <= 0) {
        // 伪路由黑洞: 在前方链路选一个不会封死的格子
        const ahead = e.path.slice(e.seg + 1, e.seg + 7).filter(p => { const c = this.cell(p.x, p.z); return c && this.isLinkish(c) && !this.isNode(c); });
        let pick = null;
        for (const p of ahead) {
          const c = this.cell(p.x, p.z);
          const blocked = new Set([p.x + ',' + p.z]);
          let ok = true;
          for (const en of this.entrances) if (!this.findPath(en.x, en.z, blocked)) { ok = false; break; }
          if (ok) for (const en of this.enemies) { if (en.flying || en === e) continue; if (!this.findPath(Math.round(en.px), Math.round(en.pz), blocked)) { ok = false; break; } }
          if (ok) { pick = c; break; }
        }
        if (pick) {
          e.skillCd = def.skill.cd;
          pick.blackhole = def.skill.dur;
          this.recomputeAll();
          this.events.push({ type: 'blackhole', x: pick.x, z: pick.z, dur: def.skill.dur, boss: e.type });
          this.effects.push({ kind: 'blackhole', x: pick.x, z: pick.z, t: 0, ttl: def.skill.dur });
        } else e.skillCd = 3;
      }
      if (e.hp / e.maxHp <= def.storm.at && !this.bossWarned[e.id + ':storm']) {
        this.bossWarned[e.id + ':storm'] = true;
        for (const t of this.towers) {
          if (Math.hypot(t.x - e.px, t.z - e.pz) <= 5 && t.shield > 0) t.shield *= def.storm.shieldFactor;
        }
        this.events.push({ type: 'bossSkill', name: def.storm.name, boss: e.type });
        this.effects.push({ kind: 'storm', x: e.px, z: e.pz, t: 0, ttl: 1.5 });
      }
    } else if (e.type === 'boss3') {
      const fr = e.hp / e.maxHp;
      let ph = 0;
      if (fr <= 0.33) ph = 2; else if (fr <= 0.66) ph = 1;
      if (ph !== e.phase) {
        e.phase = ph;
        const p = def.phases[ph];
        e.revealed = !p.stealth;
        e.armor = p.armor || 0;
        this.events.push({ type: 'phase', boss: e.type, phase: p.name });
        this.effects.push({ kind: 'phase', x: e.px, z: e.pz, t: 0, ttl: 1.5, phase: p.name });
      }
      if (e.phase === 1 && e.skillCd <= 0) {
        e.skillCd = def.phases[1].summon.cd;
        const c = this.spawnEnemy(def.phases[1].summon.type, e.entrance);
        c.path = e.path.slice(); c.seg = Math.min(e.seg + 1, e.path.length - 1); c.px = e.px; c.pz = e.pz;
        this.events.push({ type: 'summon', boss: e.type, n: 1 });
      }
      if (e.phase === 2 && e.skillCd <= 0) {
        // 锁死前方一段运维环
        const ahead = e.path.slice(e.seg + 1, e.seg + 5).filter(p => this.walkable(p.x, p.z));
        let pick = null;
        for (const p of ahead) {
          const blocked = new Set([p.x + ',' + p.z]);
          let ok = true;
          for (const en of this.entrances) if (!this.findPath(en.x, en.z, blocked)) { ok = false; break; }
          if (ok) for (const en of this.enemies) { if (en.flying || en === e) continue; if (!this.findPath(Math.round(en.px), Math.round(en.pz), blocked)) { ok = false; break; } }
          if (ok) { pick = this.cell(p.x, p.z); break; }
        }
        if (pick) {
          e.skillCd = def.phases[2].lock.cd;
          this.events.push({ type: 'bossWarn', x: pick.x, z: pick.z, boss: e.type, what: '锁死' });
          this.effects.push({ kind: 'telegraph', x: pick.x, z: pick.z, t: 0, ttl: 1.5, red: true });
          setTimeout0(this, () => {
            if (!pick.isolated && pick.type !== 'P' && pick.type !== '#') {
              pick.lock = def.phases[2].lock.dur;
              this.recomputeAll();
              this.events.push({ type: 'lock', x: pick.x, z: pick.z, boss: e.type });
              this.effects.push({ kind: 'lockFx', x: pick.x, z: pick.z, t: 0, ttl: def.phases[2].lock.dur });
            }
          }, 1.5);
        } else e.skillCd = 3;
      }
    }
  }

  forecast() {
    const w = WAVES[this.mapDef.id];
    const next = this.waveIdx + 1;
    if (next >= w.length) return null;
    const counts = {};
    for (const g of w[next]) {
      counts[g.e] = counts[g.e] || {};
      const nm = (ENEMIES[g.t] || BOSSES[g.t]).name;
      counts[g.e][nm] = (counts[g.e][nm] || 0) + g.n;
    }
    return { wave: next + 1, total: w.length, counts, boss: w[next].some(g => (ENEMIES[g.t] || BOSSES[g.t]).boss) };
  }
}

// 模拟器内的"延迟事件"(确定性: 用效果队列近似, 在 step 里用事件标记, 由渲染/逻辑消费后直接结算)
function setTimeout0(sim, fn, delay) {
  sim.effects.push({ kind: '__delay', t: 0, ttl: delay, fn });
}
// 在 step 末尾处理延迟事件 —— 放在 step 里调用
export function processDelayed(sim) {
  for (const f of sim.effects) if (f.kind === '__delay' && f.t >= f.ttl) { f.fn(); f.t = 1e9; }
}
