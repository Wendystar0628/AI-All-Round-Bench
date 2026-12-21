// 《网络安全攻防战》对局逻辑：网格、寻路与改道、塔、敌人、Boss、道具、资源与波次。
// 纯逻辑，不依赖 DOM / three.js；渲染层通过读取状态和事件队列来表现。
import {
  CELL, OLD_COST, OLD_SPEED, RELOCK_TIME, REFUND, INTEL_HOLD_TIME, MAX_STEP,
  TOWERS, towerStats, ENEMIES, BOSSES, ITEMS, MAPS,
} from './data.js';
import { Field, escapeRoute, DR, DC, NONE } from './path.js';

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sameCells(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

const BLOCK_P = 0.62;      // 敌人在阻挡塔前停下的位置（格内进度）
const SWARM_SEEK = 3.2;    // 洪泛团寻找被隔离节点的半径
export const FLY_Y = 1.45;

export class Game {
  constructor(levelId, opts = {}) {
    const map = MAPS.find((m) => m.id === levelId);
    if (!map) throw new Error('未知关卡 ' + levelId);
    this.opts = opts;
    // 演示可传入自定义波次
    this.map = opts.waves ? { ...map, waves: opts.waves } : map;
    this.rng = mulberry32(opts.seed ?? 20240607);
    this._parse();
    this._init();
  }

  // ------------------------------------------------------------ 地图解析
  _parse() {
    const L = this.map.layout;
    this.rows = L.length;
    this.cols = L[0].length;
    const n = this.cols * this.rows;
    this.n = n;
    this.type = new Uint8Array(n);
    this.walk = new Uint8Array(n);
    this.isExit = new Uint8Array(n);
    this.isEntrance = new Uint8Array(n);
    this.nodeAt = new Array(n).fill(null);
    this.nodes = [];
    this.entrances = {};
    this.exits = {};
    const nodeIds = new Set();
    for (let r = 0; r < this.rows; r++) {
      if (L[r].length !== this.cols) throw new Error(`地图 ${this.map.id} 第 ${r} 行长度 ${L[r].length} != ${this.cols}`);
      for (let c = 0; c < this.cols; c++) {
        const ch = L[r][c];
        const i = r * this.cols + c;
        let t = CELL.VOID;
        if (ch === '-') t = CELL.LINK;
        else if (ch === 'o') t = CELL.OLD;
        else if (ch === 'P') t = CELL.PLATFORM;
        else if (ch === '#') t = CELL.FACILITY;
        else if (ch === '~') t = CELL.FLOW;
        else if (ch === '=') t = CELL.GAP;
        else if (ch >= '1' && ch <= '9') {
          t = CELL.NODE;
          const id = +ch;
          if (nodeIds.has(id)) throw new Error('节点编号重复 ' + id);
          nodeIds.add(id);
          const info = this.map.nodes[id] || { name: '节点 ' + id, desc: '' };
          const node = { id, name: info.name, desc: info.desc, idx: i, c, r, device: null, relock: 0, hold: 0, holdWave: -1 };
          this.nodes.push(node);
          this.nodeAt[i] = node;
        } else if (ch === 'A' || ch === 'B' || ch === 'C') {
          t = CELL.ENTRANCE;
          this.isEntrance[i] = 1;
          this.entrances[ch] = { key: ch, idx: i, c, r, name: this.map.entrances[ch].name };
        } else if (ch === 'X' || ch === 'Y') {
          t = CELL.EXIT;
          this.isExit[i] = 1;
          this.exits[ch] = { key: ch, idx: i, c, r, name: this.map.exits[ch].name };
        }
        this.type[i] = t;
        this.walk[i] = (t === CELL.LINK || t === CELL.OLD || t === CELL.NODE || t === CELL.ENTRANCE || t === CELL.EXIT) ? 1 : 0;
      }
    }
    this.nodes.sort((a, b) => a.id - b.id);
    this.entranceKeys = Object.keys(this.entrances).sort();
    this.exitKeys = Object.keys(this.exits).sort();
    this.field = new Field(this.cols, this.rows);
    this.tmpField = new Field(this.cols, this.rows);
  }

  cx(i) { return (i % this.cols) - (this.cols - 1) / 2; }
  cz(i) { return ((i / this.cols) | 0) - (this.rows - 1) / 2; }
  exitKeyOf(idx) { for (const k of this.exitKeys) if (this.exits[k].idx === idx) return k; return null; }
  dirBetween(a, b) {
    const dc = (b % this.cols) - (a % this.cols), dr = ((b / this.cols) | 0) - ((a / this.cols) | 0);
    for (let d = 0; d < 4; d++) if (DC[d] === dc && DR[d] === dr) return d;
    return NONE;
  }

  // ------------------------------------------------------------ 初始化 / 重置
  _init() {
    const n = this.n;
    this.time = 0;
    this.compute = this.map.start.compute;
    this.intel = this.map.start.intel;
    this.core = 100; this.coreMax = 100;
    this.state = 'prep';            // prep | running | break | won | lost
    this.waveIdx = -1;
    this.waveTime = 0;
    this.breakT = 20;
    this.spawnQ = [];
    this._income = 0;
    this.isolated = new Uint8Array(n);
    this.blocked = new Uint8Array(n);
    this.slow = new Uint8Array(n);
    this.pass = new Uint8Array(n);
    this.cost = new Float32Array(n);
    this._pass = new Uint8Array(n);
    this._cost = new Float32Array(n);
    this.towers = [];
    this.towerAt = new Array(n).fill(null);
    this.towerById = new Map();
    this.enemies = [];
    this.enemyById = new Map();
    this.shots = [];
    this.zones = [];        // 协议降级区域
    this.isolators = [];    // 应急隔离器
    this.hazards = [];      // Boss 地形/冲击预警
    this.tempBlocks = [];   // 路由黑洞 / 锁死段
    this.itemCd = { isolator: 0, downgrade: 0, restore: 0 };
    this.nextId = 1;
    this.events = [];
    this.known = new Set();
    this.lureT = 0;
    this.routes = {};
    this.stats = {
      kills: {}, leaks: 0, built: 0, lost: 0, earned: 0, spent: 0, intel: 0,
      reroutes: 0, waves: 0, isolated: 0, items: 0, dmg: 0, hold: 0,
    };
    for (const nd of this.nodes) { nd.device = null; nd.relock = 0; nd.hold = 0; nd.holdWave = -1; }
    this.recompute('init');
    this.events.length = 0;
  }

  restart() { this.rng = mulberry32(this.opts.seed ?? 20240607); this._init(); }

  emit(type, data) { const ev = data || {}; ev.type = type; ev.time = this.time; this.events.push(ev); }

  // ------------------------------------------------------------ 寻路与改道
  _buildPass(pass, cost, iso, blk, slow) {
    const { n, type, walk } = this;
    for (let i = 0; i < n; i++) {
      pass[i] = (walk[i] && !iso[i] && !blk[i]) ? 1 : 0;
      // 其它入口的格子不作为过路格（代价极高），入口自身的出发代价不受影响
      cost[i] = this.isEntrance[i] ? 1000 : ((type[i] === CELL.OLD || slow[i] > 0) ? OLD_COST : 1);
    }
  }

  recompute(reason) {
    this._buildPass(this.pass, this.cost, this.isolated, this.blocked, this.slow);
    this.field.compute(this.pass, this.cost, this.isExit);
    const old = this.routes;
    const routes = {};
    const changed = [];
    for (const k of this.entranceKeys) {
      const cells = this.field.route(this.entrances[k].idx);
      routes[k] = { cells, exit: cells ? this.exitKeyOf(cells[cells.length - 1]) : null };
      if (old[k] && !sameCells(old[k].cells, cells)) changed.push(k);
    }
    this.routes = routes;
    for (const e of this.enemies) {
      if (e.flying || e.dead) continue;
      this._replan(e, this.field, this.pass);
    }
    if (reason !== 'init' && changed.length) this.stats.reroutes += changed.length;
    this.emit('routes', { reason, changed });
  }

  // 敌人重新寻路的最小代价（沿用当前目标格，或掉头）
  _replanCost(e, field, pass) {
    const d = e.dir;
    let a = Infinity, b = Infinity;
    if (pass[e.to]) a = field.dist[e.to * 5 + e.dir] + (1 - e.p);
    // 掉头：回到 from 的中心后不再受来向约束
    if (pass[e.from] && e.p > 0) b = field.dist[e.from * 5 + NONE] + e.p;
    return Math.min(a, b);
  }

  _replan(e, field, pass) {
    e.escape = false;
    e.trapped = false;
    if (e.p <= 0) {
      // 正好位于 from 的中心
      if (pass[e.from]) {
        const s = field.startState(e.from);
        if (s >= 0) {
          e.to = (s / 5) | 0; e.dir = s % 5;
          e.route = field.routeFromState(s);
          e.remain = field.dist[s] + 1;
          this._syncExit(e, field);
          return;
        }
      }
    } else {
      const d = e.dir;
      let a = Infinity, b = Infinity;
      if (pass[e.to]) a = field.dist[e.to * 5 + d] + (1 - e.p);
      if (pass[e.from]) b = field.dist[e.from * 5 + NONE] + e.p;
      if (a <= b && a !== Infinity) {
        e.route = field.routeFromState(e.to * 5 + d);
        e.remain = a;
        this._syncExit(e, field);
        return;
      }
      if (b < Infinity) {
        // 掉头
        const from = e.from, to = e.to;
        e.from = to; e.to = from; e.p = 1 - e.p; e.dir = (d + 2) & 3;
        e.route = field.routeFromState(e.to * 5 + NONE);
        e.remain = b;
        this._syncExit(e, field);
        return;
      }
    }
    // 被困在封锁格上：允许离开封锁区
    const cur = e.p < 0.5 ? e.from : e.to;
    const esc = escapeRoute(this.cols, this.rows, cur, pass, field.cost, this.isExit);
    if (esc && esc.length > 1) {
      e.from = cur; e.to = cur; e.p = 0;
      e.dir = this.dirBetween(cur, esc[1]);
      e.route = esc.slice(2);
      e.escape = true;
      e.remain = field.startCost(cur);
    } else {
      e.trapped = true;
    }
    this._syncExit(e, field);
  }

  _syncExit(e, field) {
    if (e.trapped) return;
    const full = field.route(e.to);
    if (full) e.exitKey = this.exitKeyOf(full[full.length - 1]);
  }

  // 预览一次通行/速度变化：返回新路线、变化的入口、是否封死及封死位置
  preview(action) {
    const iso = this.isolated.slice(), blk = this.blocked.slice(), slw = this.slow.slice();
    if (action.kind === 'isolate') iso[action.idx] = 1;
    else if (action.kind === 'release') iso[action.idx] = 0;
    else if (action.kind === 'block') for (const c of action.cells) blk[c] = 1;
    else if (action.kind === 'slow') for (const c of action.cells) slw[c]++;
    const pass = this._pass, cost = this._cost;
    this._buildPass(pass, cost, iso, blk, slw);
    const f = this.tmpField;
    f.compute(pass, cost, this.isExit);
    const routes = {};
    const changed = [];
    for (const k of this.entranceKeys) {
      const cells = f.route(this.entrances[k].idx);
      routes[k] = { cells, exit: cells ? this.exitKeyOf(cells[cells.length - 1]) : null };
      if (!sameCells(cells, this.routes[k].cells)) changed.push(k);
    }
    let seal = null;
    for (const k of this.entranceKeys) {
      if (!routes[k].cells) { seal = { type: 'entrance', key: k, idx: this.entrances[k].idx, label: `入口 ${k}「${this.entrances[k].name}」` }; break; }
    }
    if (!seal) {
      for (const e of this.enemies) {
        if (e.flying || e.dead) continue;
        if (this._replanCost(e, f, pass) === Infinity) {
          seal = { type: 'enemy', idx: e.p < 0.5 ? e.from : e.to, label: `场上的${e.def.name}`, enemyId: e.id };
          break;
        }
      }
    }
    return { ok: !seal, seal, routes, changed };
  }

  // ------------------------------------------------------------ 节点隔离
  _isolate(node, device, reason) {
    node.device = device;
    this.isolated[node.idx] = 1;
    node.hold = 0;
    this.stats.isolated++;
    this.recompute('isolate');
    this.emit('node', { node, isolated: true, reason });
  }

  _release(node, reason) {
    if (!node.device) return;
    node.device = null;
    this.isolated[node.idx] = 0;
    node.relock = RELOCK_TIME;
    node.hold = 0;
    this.recompute('release');
    this.emit('node', { node, isolated: false, reason });
  }

  _updateNodes(h) {
    let ground = 0;
    for (const e of this.enemies) if (!e.flying && !e.dead) { ground++; break; }
    for (const node of this.nodes) {
      if (node.relock > 0) node.relock = Math.max(0, node.relock - h);
      if (node.device && node.device.kind === 'tower' && ground > 0 && this.state === 'running') {
        node.hold += h;
        this.stats.hold += h;
        if (node.hold >= INTEL_HOLD_TIME && node.holdWave !== this.waveIdx) {
          node.hold = 0; node.holdWave = this.waveIdx;
          this.intel += 1; this.stats.intel += 1;
          this.emit('intel', { amount: 1, reason: 'hold', node });
        }
      }
    }
  }

  // ------------------------------------------------------------ 波次
  startWave(i) {
    if (this.state === 'won' || this.state === 'lost') return;
    if (i < 0 || i >= this.map.waves.length) return;
    this.waveIdx = i;
    this.waveTime = 0;
    this.state = 'running';
    const q = [];
    for (const g of this.map.waves[i]) {
      for (let k = 0; k < g.n; k++) q.push({ t: g.at + k * g.gap, e: g.e, t2: g.t });
      if (!this.known.has(g.t)) { this.known.add(g.t); this.emit('newEnemy', { enemy: g.t, entrance: g.e }); }
    }
    q.sort((a, b) => a.t - b.t);
    this.spawnQ = q;
    this.emit('wave', { idx: i, flood: this.map.waves[i].some((g) => g.gap <= 0.65) && this.entranceKeys.length === 3 });
  }

  startNextWave() {
    if (this.state === 'prep') this.startWave(0);
    else if (this.state === 'break') this.startWave(this.waveIdx + 1);
  }

  _updateWaves(h) {
    if (this.state === 'prep' || this.state === 'break') {
      this.breakT -= h;
      if (this.breakT <= 0) this.startNextWave();
      return;
    }
    if (this.state !== 'running') return;
    this.waveTime += h;
    while (this.spawnQ.length && this.spawnQ[0].t <= this.waveTime) {
      const s = this.spawnQ.shift();
      this.spawnEnemy(s.t2, s.e);
    }
    if (!this.spawnQ.length && !this.enemies.some((e) => !e.dead)) {
      this.stats.waves++;
      const bonus = 40 + 10 * this.waveIdx;
      this.compute += bonus; this.stats.earned += bonus;
      this.intel += 1; this.stats.intel += 1;
      this.emit('waveClear', { idx: this.waveIdx, bonus });
      if (this.waveIdx >= this.map.waves.length - 1) {
        this.state = 'won';
        this.emit('won', {});
      } else {
        this.state = 'break';
        this.breakT = 12;
      }
    }
  }

  // ------------------------------------------------------------ 敌人
  spawnEnemy(type, entranceKey, opts = {}) {
    // opts.at：从指定格子出发（演示用）
    const def = ENEMIES[type] || BOSSES[type];
    if (!def) throw new Error('未知敌人 ' + type);
    const ent = this.entrances[entranceKey];
    if (!ent) throw new Error('未知入口 ' + entranceKey);
    const isBoss = !!BOSSES[type];
    const hpMul = (isBoss ? 1 : this.map.hpScale * (1 + 0.085 * Math.max(0, this.waveIdx))) * (opts.hpMul ?? 1);
    const maxHp = Math.round(def.hp * hpMul);
    const e = {
      id: this.nextId++, type, def, isBoss, entrance: entranceKey,
      hp: maxHp, maxHp, shield: 0, speed: def.speed, blockCost: def.block,
      from: ent.idx, to: ent.idx, p: 0, dir: NONE, route: [], remain: 0,
      x: this.cx(ent.idx), z: this.cz(ent.idx), yaw: 0, flying: !!def.flying,
      dead: false, revealed: !def.disguised, revealT: 0, cloakable: false, scan: 0,
      blockedBy: 0, luredBy: 0, lureT: 0, targetId: 0, atkCd: 0.5 + this.rng() * 0.5,
      slowT: 0, slowF: 0, stunT: 0, markT: 0, age: 0, moved: 0,
      isCopy: !!opts.isCopy, copied: false, assault: null, assaultCd: 0, auraCd: 1,
      anim: { atk: 9, hit: 9 }, aim: null, escape: false, trapped: false,
      spawnT: 0.35,
    };
    if (isBoss) {
      e.boss = { stage: 0, cd: 7, armor: 0, haste: 1, spawnCd: 4, lockCd: 0 };
      if (type === 'zheying') { e.cloakable = true; e.revealed = false; }
      e.atkCd = 9;
    }
    if (e.flying) {
      const route = this.routes[entranceKey];
      const exitIdx = route.cells ? route.cells[route.cells.length - 1] : this.exits[this.exitKeys[0]].idx;
      const x0 = this.cx(ent.idx), z0 = this.cz(ent.idx), x1 = this.cx(exitIdx), z1 = this.cz(exitIdx);
      const d = Math.hypot(x1 - x0, z1 - z0);
      e.fly = { x0, z0, x1, z1, d, exit: exitIdx };
      e.remain = d;
      e.yaw = Math.atan2(x1 - x0, z1 - z0);
      e.exitKey = this.exitKeyOf(exitIdx);
    } else {
      const start = opts.at != null ? opts.at : ent.idx;
      const s = this.field.startState(start);
      if (s < 0) { e.trapped = true; } else {
        e.from = start;
        e.to = (s / 5) | 0; e.dir = s % 5;
        e.route = this.field.routeFromState(s);
        e.remain = this.field.dist[s] + 1;
      }
      e.exitKey = this.routes[entranceKey].exit;
      if (opts.at != null) this._place(e);
    }
    this.enemies.push(e);
    this.enemyById.set(e.id, e);
    this.emit('spawn', { enemy: e });
    return e;
  }

  _reveal(e, reason) {
    if (e.revealed) return;
    e.revealed = true; e.scan = 0;
    if (e.cloakable) e.revealT = 5;
    this.emit('reveal', { enemy: e, reason });
  }

  _leak(e) {
    e.dead = true;
    const dmg = e.def.core;
    this.core = Math.max(0, this.core - dmg);
    this.stats.leaks++;
    this.emit('leak', { enemy: e, dmg, exit: e.exitKey });
  }

  _kill(e, src) {
    if (e.dead) return;
    e.dead = true;
    const def = e.def;
    const reward = e.isCopy ? Math.max(1, Math.round(def.reward * 0.4)) : (def.reward || 0);
    this.compute += reward; this.stats.earned += reward;
    this.stats.kills[e.type] = (this.stats.kills[e.type] || 0) + 1;
    if (def.key && !e.isCopy) { this.intel += 1; this.stats.intel += 1; this.emit('intel', { amount: 1, reason: 'kill', enemy: e }); }
    if (src && src.towerId) { const t = this.towerById.get(src.towerId); if (t) t.kills++; }
    this._unblock(e);
    this._clearLure(e);
    if (e.type === 'trojan' && !e.revealed && src && src.kind === 'aoe') this._payload(e);
    if (e.isBoss) { this.emit('bossDown', { enemy: e }); }
    this.emit('death', { enemy: e, src, reward });
  }

  _payload(e) {
    const p = e.def.payload;
    this.emit('payload', { x: e.x, z: e.z, r: p.r });
    for (const t of this.towers.slice()) {
      if (Math.hypot(t.x - e.x, t.z - e.z) <= p.r) this._damageTower(t, p.dmg, e);
    }
  }

  damageEnemy(e, dmg, src) {
    if (e.dead) return;
    if (e.markT > 0) dmg *= 1.2;
    if (e.boss && e.boss.armor > 0) dmg *= 1 - e.boss.armor;
    if (e.shield > 0) {
      const a = Math.min(e.shield, dmg);
      e.shield -= a; dmg -= a;
      if (e.shield <= 0) this.emit('shieldBreak', { enemy: e });
    }
    e.hp -= dmg;
    e.anim.hit = 0;
    this.stats.dmg += dmg;
    if (e.hp <= 0) this._kill(e, src);
  }

  _unblock(e) {
    if (!e.blockedBy) return;
    const t = this.towerById.get(e.blockedBy);
    if (t) { t.blocked.delete(e.id); t.load = Math.max(0, t.load - e.blockCost); }
    e.blockedBy = 0;
  }

  _clearLure(e) {
    if (!e.luredBy) return;
    const t = this.towerById.get(e.luredBy);
    if (t) t.reserved = Math.max(0, t.reserved - e.blockCost);
    e.luredBy = 0;
  }

  _block(e, t) {
    e.blockedBy = t.id;
    t.blocked.add(e.id);
    t.load += e.blockCost;
    this._clearLure(e);
    if (e.p > BLOCK_P) e.p = BLOCK_P;
    if (!e.revealed) this._reveal(e, 'block');
    this.emit('block', { enemy: e, tower: t });
  }

  _checkBlock(e) {
    if (e.blockedBy || e.isBoss) return;
    const t = this.towerAt[e.to];
    if (t && t.stats.block && e.p >= BLOCK_P && e.p < 0.8) {
      const cap = t.stats.block - t.load - (e.luredBy === t.id ? t.reserved - e.blockCost : 0);
      if (cap >= e.blockCost) { this._block(e, t); return; }
    }
    const node = this.nodeAt[e.from];
    if (node && node.device && node.device.kind === 'tower') {
      const tw = this.towerById.get(node.device.id);
      if (tw && tw.type === 'firewall' && tw.load + tw.blockCost <= tw.stats.block) { this._block(e, tw); }
    }
  }

  _moveFlying(e, h) {
    const f = e.fly;
    let v = e.speed;
    if (e.slowT > 0) v *= 1 - e.slowF;
    e.flyT = (e.flyT || 0) + v * h;
    e.moved += v * h;
    const k = Math.min(1, e.flyT / f.d);
    e.x = f.x0 + (f.x1 - f.x0) * k;
    e.z = f.z0 + (f.z1 - f.z0) * k;
    e.remain = f.d * (1 - k);
    if (k >= 1) this._leak(e);
  }

  _moveEnemy(e, h) {
    let v = e.speed;
    const cur = e.p < 0.5 ? e.from : e.to;
    if (this.type[cur] === CELL.OLD || this.slow[cur] > 0) v *= OLD_SPEED;
    if (e.slowT > 0) v *= 1 - e.slowF;
    if (e.boss) v *= e.boss.haste;
    e.p += v * h;
    e.moved += v * h;
    let guard = 6;
    while (e.p >= 1 && guard-- > 0) {
      if (this.isExit[e.to]) return true;
      const arrived = e.to;
      e.from = arrived;
      e.p -= 1;
      if (e.assault && e.assault.cell === arrived) {
        e.atAssault = true; e.p = 0; e.route = [];
        return false;
      }
      if (e.lurePath) { e.lurePath = null; }
      if (!e.route.length) {
        this._replan(e, this.field, this.pass);
        if (e.trapped || !e.route.length) { e.p = 0; return false; }
      }
      const nx = e.route.shift();
      e.dir = this.dirBetween(arrived, nx);
      e.to = nx;
      // 蠕虫复制：首次经过直通的交换节点
      if (e.type === 'worm' && !e.isCopy && !e.copied && this.type[arrived] === CELL.NODE) {
        e.copied = true;
        this._copyWorm(e);
      }
      this.emit('step', { enemy: e, cell: arrived });
    }
    e.remain = this.field.dist[e.to * 5 + e.dir] + (1 - e.p);
    return false;
  }

  _copyWorm(src) {
    const c = this.spawnEnemy('worm', src.entrance, { isCopy: true, hpMul: src.maxHp / (ENEMIES.worm.hp * this.map.hpScale * (1 + 0.085 * Math.max(0, this.waveIdx))) });
    c.from = src.from; c.to = src.to; c.p = src.p; c.dir = src.dir; c.route = src.route.slice();
    c.remain = src.remain;
    c.copied = true;
    c.x = src.x; c.z = src.z; c.yaw = src.yaw;
    this.emit('wormCopy', { src, copy: c });
  }

  _place(e) {
    if (e.flying) return;
    const x0 = this.cx(e.from), z0 = this.cz(e.from), x1 = this.cx(e.to), z1 = this.cz(e.to);
    e.x = x0 + (x1 - x0) * e.p;
    e.z = z0 + (z1 - z0) * e.p;
    const dx = x1 - x0, dz = z1 - z0;
    // 攻击时面向目标，其余时间面向行进方向
    if (e.aim && e.anim.atk < 1.1) e.yaw = Math.atan2(e.aim.x - e.x, e.aim.z - e.z);
    else if (dx || dz) e.yaw = Math.atan2(dx, dz);
  }

  // 敌人攻击塔
  _attackTower(e, t, dmg, kind) {
    e.anim.atk = 0;
    e.aim = { x: t.x, z: t.z };
    e.targetId = t.id;
    this._damageTower(t, dmg, e, kind);
  }

  _damageTower(t, dmg, src, kind) {
    if (t.hp <= 0) return;
    if (t.shield > 0) {
      const a = Math.min(t.shield, dmg);
      t.shield -= a; dmg -= a;
      if (t.shield <= 0) { t.shield = 0; this.emit('shieldBreak', { tower: t }); }
    }
    t.hp -= dmg;
    this.emit('towerHit', { tower: t, dmg, src, kind: kind || 'melee' });
    if (t.hp <= 0) this._destroyTower(t, src);
  }

  _encrypt(t, dur) {
    if (t.type === 'honeypot' || t.hp <= 0) return false;
    t.encrypted = Math.max(t.encrypted, dur);
    this.emit('encrypt', { tower: t, dur });
    return true;
  }

  _destroyTower(t, src) {
    t.hp = 0;
    this._removeTower(t);
    this.stats.lost++;
    this.emit('towerDown', { tower: t, src });
  }

  _removeTower(t) {
    const i = this.towers.indexOf(t);
    if (i >= 0) this.towers.splice(i, 1);
    this.towerAt[t.idx] = null;
    this.towerById.delete(t.id);
    for (const e of this.enemies) {
      if (e.blockedBy === t.id) { e.blockedBy = 0; if (!e.dead && !e.flying) this._replan(e, this.field, this.pass); }
      if (e.luredBy === t.id) { e.luredBy = 0; if (!e.dead && !e.flying && !e.blockedBy) this._replan(e, this.field, this.pass); }
    }
    for (const o of this.towers) if (o.healIds) o.healIds = o.healIds.filter((id) => id !== t.id);
    if (t.node && t.node.device && t.node.device.kind === 'tower' && t.node.device.id === t.id) {
      this._release(t.node, 'destroyed');
    }
  }

  // 蜜罐诱敌：吸引附近正在攻击塔的地面敌人
  _updateLure(h) {
    this.lureT -= h;
    if (this.lureT > 0) return;
    this.lureT = 0.3;
    for (const hp of this.towers) {
      if (hp.type !== 'honeypot') continue;
      const R = hp.stats.lure;
      for (const e of this.enemies) {
        if (e.dead || e.flying || e.isBoss || e.luredBy || e.stunT > 0) continue;
        if (e.type !== 'worm' && e.type !== 'swarm') continue;
        if (Math.hypot(e.x - hp.x, e.z - hp.z) > R) continue;
        if (!e.blockedBy || e.blockedBy === hp.id) continue;
        if (hp.load + hp.reserved + e.blockCost > hp.stats.block) continue;
        const path = this._linkPath(e, hp.idx, 5);
        if (!path) continue;
        this._unblock(e);
        this._clearLure(e);
        e.luredBy = hp.id; hp.reserved += e.blockCost; e.lureT = 0;
        const cur = e.p < 0.5 ? e.from : e.to;
        e.from = cur; e.to = cur; e.p = 0;
        e.route = path;
        if (path.length) { e.dir = this.dirBetween(cur, path[0]); e.to = path.shift(); }
        this.emit('lure', { enemy: e, tower: hp });
      }
    }
  }

  // 沿可通行格从敌人位置到目标格的最短路径（不含起点），深度受限
  _linkPath(e, target, maxDepth) {
    const start = e.p < 0.5 ? e.from : e.to;
    if (start === target) return [];
    const prev = new Map([[start, -1]]);
    let frontier = [start];
    for (let depth = 0; depth < maxDepth && frontier.length; depth++) {
      const next = [];
      for (const cell of frontier) {
        const c = cell % this.cols, r = (cell / this.cols) | 0;
        for (let d = 0; d < 4; d++) {
          const nc = c + DC[d], nr = r + DR[d];
          if (nc < 0 || nr < 0 || nc >= this.cols || nr >= this.rows) continue;
          const p = nr * this.cols + nc;
          if (prev.has(p)) continue;
          if (p !== target && !this.pass[p]) continue;
          prev.set(p, cell);
          if (p === target) {
            const out = [];
            for (let x = p; x !== start; x = prev.get(x)) out.push(x);
            return out.reverse();
          }
          next.push(p);
        }
      }
      frontier = next;
    }
    return null;
  }

  _updateEnemies(h) {
    this._updateLure(h);
    const list = this.enemies;
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      if (e.dead) continue;
      e.age += h;
      if (e.spawnT > 0) { e.spawnT -= h; }
      e.anim.atk += h; e.anim.hit += h;
      if (e.slowT > 0) e.slowT -= h;
      if (e.markT > 0) e.markT -= h;
      if (e.revealT > 0) { e.revealT -= h; if (e.revealT <= 0 && e.cloakable) e.revealed = false; }
      if (e.stunT > 0) { e.stunT -= h; if (e.stunT <= 0) this.emit('stunEnd', { enemy: e }); this._place(e); continue; }
      if (e.flying) { this._moveFlying(e, h); continue; }
      const cur = e.p < 0.5 ? e.from : e.to;
      if (!e.revealed && (this.type[cur] === CELL.OLD || this.slow[cur] > 0)) this._reveal(e, 'oldlink');
      this._think(e, h);
      if (e.dead) continue;
      if (e.stunT > 0) { this._place(e); continue; }
      if (e.luredBy) { e.lureT += h; if (e.lureT > 5) { this._clearLure(e); this._replan(e, this.field, this.pass); } }
      if (e.blockedBy || (e.assault && e.atAssault)) { this._place(e); continue; }
      this._checkBlock(e);
      if (e.blockedBy) { this._place(e); continue; }
      if (this._moveEnemy(e, h)) { this._leak(e); continue; }
      this._place(e);
    }
  }

  _think(e, h) {
    e.atkCd -= h;
    const def = e.def;
    if (e.isBoss) { this._bossThink(e, h); return; }
    if (e.type === 'swarm') this._swarmThink(e, h);
    else if (e.type === 'ransom') this._ransomThink(e, h);
    else if (e.type === 'packer') this._packerThink(e, h);
    if (e.blockedBy) {
      const t = this.towerById.get(e.blockedBy);
      if (!t) { e.blockedBy = 0; return; }
      if (def.melee && e.atkCd <= 0) {
        e.atkCd = def.melee.rate;
        this._attackTower(e, t, def.melee.dmg, 'melee');
      }
    }
  }

  _swarmThink(e, h) {
    if (e.assault) {
      const node = e.assault.node;
      if (!node.device) {
        e.assault = null; e.atAssault = false; e.assaultCd = 5;
        this._replan(e, this.field, this.pass);
        return;
      }
      if (e.atAssault && e.atkCd <= 0) {
        e.atkCd = e.def.melee.rate;
        e.anim.atk = 0;
        const dev = node.device;
        e.aim = { x: this.cx(node.idx), z: this.cz(node.idx) };
        e.targetId = dev.kind === 'tower' ? dev.id : 0;
        this.emit('assault', { enemy: e, node, x: this.cx(node.idx), z: this.cz(node.idx) });
        this._damageNode(node, e.def.nodeDmg, e);
      }
      return;
    }
    if (e.assaultCd > 0) { e.assaultCd -= h; return; }
    if (e.blockedBy || e.luredBy) return;
    e.assaultCd = 0.5;
    let best = null;
    for (const node of this.nodes) {
      if (!node.device) continue;
      const nx = this.cx(node.idx), nz = this.cz(node.idx);
      if (Math.hypot(e.x - nx, e.z - nz) > SWARM_SEEK) continue;
      // 找节点的可通行相邻格
      let path = null;
      for (let d = 0; d < 4; d++) {
        const nc = node.c + DC[d], nr = node.r + DR[d];
        if (nc < 0 || nr < 0 || nc >= this.cols || nr >= this.rows) continue;
        const p = nr * this.cols + nc;
        if (!this.pass[p] || this.isExit[p]) continue;
        const pp = this._linkPath(e, p, 7);
        if (pp && (!path || pp.length < path.length)) path = pp;
      }
      if (path) { best = { node, path }; break; }
    }
    if (best) {
      const cur = e.p < 0.5 ? e.from : e.to;
      const cell = best.path.length ? best.path[best.path.length - 1] : cur;
      e.assault = { node: best.node, cell };
      e.atAssault = false;
      e.from = cur; e.to = cur; e.p = 0;
      e.route = best.path;
      if (best.path.length) { e.dir = this.dirBetween(cur, best.path[0]); e.to = best.path.shift(); }
      this.emit('assaultStart', { enemy: e, node: best.node });
    }
  }

  _damageNode(node, dmg, src) {
    const dev = node.device;
    if (!dev) return;
    if (dev.kind === 'tower') {
      const t = this.towerById.get(dev.id);
      if (t) this._damageTower(t, dmg, src, 'node');
    } else {
      dev.ref.hp -= dmg;
      this.emit('isolatorHit', { node, dmg, src });
      if (dev.ref.hp <= 0) this._destroyIsolator(dev.ref, src);
    }
  }

  _ransomThink(e, h) {
    if (e.atkCd > 0) return;
    const r = e.def.ranged;
    let best = null, bestD = Infinity, honey = null, honeyD = Infinity;
    for (const t of this.towers) {
      const d = Math.hypot(t.x - e.x, t.z - e.z);
      if (d > r.range) continue;
      if (t.type === 'honeypot') { if (d < honeyD) { honeyD = d; honey = t; } }
      else if (d < bestD) { bestD = d; best = t; }
    }
    const target = honey || best;
    if (!target) return;
    e.atkCd = r.rate;
    e.anim.atk = 0;
    e.aim = { x: target.x, z: target.z };
    e.targetId = target.id;
    this.shots.push({
      id: this.nextId++, kind: 'lock', x: e.x, y: 0.5, z: e.z, sx: e.x, sz: e.z,
      targetTower: target.id, speed: 5, dmg: r.dmg, encrypt: r.encrypt, src: e.id, t: 0,
    });
    this.emit('shot', { kind: 'lock', enemy: e, tower: target });
  }

  _packerThink(e, h) {
    e.auraCd -= h;
    if (e.auraCd > 0) return;
    e.auraCd = e.def.aura.rate;
    let n = 0;
    for (const o of this.enemies) {
      if (o === e || o.dead || o.isBoss || o.shield > 0) continue;
      if (Math.hypot(o.x - e.x, o.z - e.z) > e.def.aura.r) continue;
      o.shield = e.def.aura.shield * (1 + 0.05 * Math.max(0, this.waveIdx));
      n++;
      this.emit('shield', { enemy: o, by: e });
    }
    if (n) this.emit('aura', { enemy: e });
  }

  // ------------------------------------------------------------ Boss
  _bossThink(e, h) {
    const b = e.boss;
    const frac = e.hp / e.maxHp;
    b.cd -= h;
    if (e.type === 'wankui') {
      if (b.cd <= 0) { b.cd = 9; this._bossFlood(e); }
      if (frac < 0.7 && b.stage < 1) { b.stage = 1; this._bossSpawn(e, 'worm', 6); this.emit('bossPhase', { enemy: e, stage: 1, name: '释放蠕虫群' }); }
      if (frac < 0.4 && b.stage < 2) { b.stage = 2; this._bossSpawn(e, 'worm', 8); this.emit('bossPhase', { enemy: e, stage: 2, name: '释放蠕虫群' }); }
    } else if (e.type === 'mirage') {
      if (b.cd <= 0) { b.cd = 12; this._bossRouteCut(e, 'blackhole'); }
      if (frac < 0.66 && b.stage < 1) { b.stage = 1; this._bossStorm(e); }
      if (frac < 0.33 && b.stage < 2) { b.stage = 2; this._bossStorm(e); }
    } else if (e.type === 'zheying') {
      const stage = frac > 0.66 ? 0 : (frac > 0.33 ? 1 : 2);
      if (stage > b.stage) {
        b.stage = stage;
        if (stage === 1) { b.armor = 0.4; e.cloakable = false; e.revealed = true; this.emit('bossPhase', { enemy: e, stage: 1, name: '提权' }); }
        if (stage === 2) { b.armor = 0.4; b.haste = 1.25; b.lockCd = 1.5; this.emit('bossPhase', { enemy: e, stage: 2, name: '破坏' }); }
      }
      if (b.stage >= 1) {
        b.spawnCd -= h;
        if (b.spawnCd <= 0) { b.spawnCd = 7; this._bossSpawn(e, 'trojan', 3); }
      }
      if (b.stage >= 2) {
        b.lockCd -= h;
        if (b.lockCd <= 0) { b.lockCd = 15; this._bossRouteCut(e, 'lock'); }
      }
    }
  }

  _bossSpawn(e, type, n) {
    for (let i = 0; i < n; i++) {
      const c = this.spawnEnemy(type, e.entrance, { isCopy: true, hpMul: 0.8 });
      // 落在 Boss 身后
      c.from = e.from; c.to = e.to; c.p = Math.max(0, e.p - 0.12 * (i + 1)); c.dir = e.dir;
      c.route = e.route.slice();
      c.remain = e.remain + 0.3 * (i + 1);
      c.x = e.x; c.z = e.z;
      this._place(c);
      c.revealed = false;
    }
    this.emit('bossSpawn', { enemy: e, type, n });
  }

  _bossFlood(e) {
    // 优先冲击附近的被隔离节点，否则重击最近的阻挡塔
    let node = null, bd = 6.5;
    for (const nd of this.nodes) {
      if (!nd.device) continue;
      const d = Math.hypot(this.cx(nd.idx) - e.x, this.cz(nd.idx) - e.z);
      if (d < bd) { bd = d; node = nd; }
    }
    let tower = null;
    if (!node) {
      let td = 3.6;
      for (const t of this.towers) {
        const d = Math.hypot(t.x - e.x, t.z - e.z);
        if (d < td && t.stats.block) { td = d; tower = t; }
      }
    }
    if (!node && !tower) return;
    this.hazards.push({ id: this.nextId++, kind: 'flood', t: 2.2, node, tower, boss: e.id, x: node ? this.cx(node.idx) : tower.x, z: node ? this.cz(node.idx) : tower.z });
    this.emit('warning', { kind: 'flood', x: node ? this.cx(node.idx) : tower.x, z: node ? this.cz(node.idx) : tower.z, t: 2.2, node, tower, boss: e.id });
  }

  _resolveFlood(hz) {
    const boss = this.enemyById.get(hz.boss);
    if (hz.node) {
      const node = hz.node;
      if (!node.device) return;
      this.emit('flood', { x: this.cx(node.idx), z: this.cz(node.idx), node });
      const dev = node.device;
      if (dev.kind === 'item') {
        this._destroyIsolator(dev.ref, boss);
      } else {
        const t = this.towerById.get(dev.id);
        if (t) this._damageTower(t, t.maxHp * 0.65 + 40, boss, 'flood');
      }
      for (const t of this.towers.slice()) {
        if (Math.hypot(t.x - this.cx(node.idx), t.z - this.cz(node.idx)) <= 1.6) this._damageTower(t, 40, boss, 'flood');
      }
    } else if (hz.tower && hz.tower.hp > 0) {
      this.emit('flood', { x: hz.tower.x, z: hz.tower.z, tower: hz.tower });
      this._damageTower(hz.tower, 130, boss, 'flood');
    }
  }

  _bossStorm(e) {
    this.emit('bossPhase', { enemy: e, stage: e.boss.stage, name: '路由风暴' });
    this.emit('storm', { x: e.x, z: e.z, r: 3.6 });
    for (const t of this.towers) {
      if (Math.hypot(t.x - e.x, t.z - e.z) > 3.6) continue;
      if (t.shield > 0) { t.shield = 0; t.shieldT = 0; this.emit('shieldBreak', { tower: t }); }
      t.jam = 6;
      this._damageTower(t, 45, e, 'storm');
    }
  }

  // 在 Boss 前方链路制造临时黑洞 / 锁死段：先预警，位置必须不封死任何入口与敌人
  _bossRouteCut(e, kind) {
    const cells = [e.to, ...e.route];
    const cand = [];
    const free = (c) => (this.type[c] === CELL.LINK || this.type[c] === CELL.OLD) && !this.blocked[c] && !this.isolated[c]
      && !this.hazards.some((hz) => hz.cells && hz.cells.includes(c));
    // 由近及远，先长后短
    for (let i = 2; i <= 10; i++) {
      for (const len of [3, 2]) {
        if (i + len - 1 >= cells.length) continue;
        const seg = cells.slice(i, i + len);
        if (seg.every(free)) cand.push(seg);
      }
    }
    for (const seg of cand) {
      const pv = this.preview({ kind: 'block', cells: seg });
      if (!pv.ok) continue;
      this.hazards.push({ id: this.nextId++, kind, t: 2.6, cells: seg, dur: kind === 'lock' ? 12 : 9, boss: e.id });
      this.emit('warning', { kind, cells: seg, t: 2.6, boss: e.id });
      return true;
    }
    this.emit('bossFail', { enemy: e, kind });
    return false;
  }

  _updateHazards(h) {
    for (let i = this.hazards.length - 1; i >= 0; i--) {
      const hz = this.hazards[i];
      hz.t -= h;
      if (hz.t > 0) continue;
      this.hazards.splice(i, 1);
      if (hz.kind === 'flood') { this._resolveFlood(hz); continue; }
      const cells = hz.cells;
      const free = cells.every((c) => (this.type[c] === CELL.LINK || this.type[c] === CELL.OLD) && !this.blocked[c] && !this.isolated[c]);
      const pv = free ? this.preview({ kind: 'block', cells }) : null;
      if (!pv || !pv.ok) {
        // 局面已变：改选不会封死的位置
        const boss = this.enemyById.get(hz.boss);
        if (boss && !boss.dead) this._bossRouteCut(boss, hz.kind);
        continue;
      }
      for (const c of cells) this.blocked[c] = 1;
      this.tempBlocks.push({ id: hz.id, kind: hz.kind, cells, t: hz.dur, dur: hz.dur });
      this.recompute('block');
      this.emit('terrain', { kind: hz.kind, cells, on: true, changed: pv.changed });
    }
    for (let i = this.tempBlocks.length - 1; i >= 0; i--) {
      const b = this.tempBlocks[i];
      b.t -= h;
      if (b.t > 0) continue;
      this.tempBlocks.splice(i, 1);
      for (const c of b.cells) this.blocked[c] = 0;
      this.recompute('unblock');
      this.emit('terrain', { kind: b.kind, cells: b.cells, on: false });
    }
  }

  // ------------------------------------------------------------ 塔
  _costOf(type, idx) {
    const def = TOWERS[type];
    let intel = def.cost.intel || 0;
    if (type === 'firewall' && this.type[idx] === CELL.NODE) intel += def.nodeIntel;
    return { compute: def.cost.compute, intel };
  }

  canDeploy(type, idx) {
    const def = TOWERS[type];
    if (this.state === 'won' || this.state === 'lost') return { ok: false, reason: '对局已结束' };
    if (idx < 0 || idx >= this.n) return { ok: false, reason: '超出战场范围' };
    const t = this.type[idx];
    if (this.towerAt[idx]) return { ok: false, reason: '该位置已有设备' };
    if (def.place === 'link' && t !== CELL.LINK && t !== CELL.OLD) {
      if (t === CELL.NODE && type === 'firewall') { /* 防火墙也可部署在节点 */ } else {
        return { ok: false, reason: t === CELL.NODE ? '该设备不能部署在交换节点上' : (t === CELL.PLATFORM ? '该设备只能部署在链路上' : '这里不能部署') };
      }
    }
    if (def.place === 'platform' && t !== CELL.PLATFORM) return { ok: false, reason: '该设备只能部署在设备平台上' };
    if (def.place === 'node' && t !== CELL.NODE) return { ok: false, reason: '网闸只能部署在交换节点上' };
    const cost = this._costOf(type, idx);
    if (t === CELL.NODE) {
      const node = this.nodeAt[idx];
      if (node.device) return { ok: false, reason: '该节点已被隔离' };
      if (node.relock > 0) return { ok: false, reason: `节点刚恢复直通，${Math.ceil(node.relock)} 秒后才能再次隔离`, relock: true };
      const pv = this.preview({ kind: 'isolate', idx });
      if (!pv.ok) return { ok: false, reason: `会封死${pv.seal.label}`, seal: pv.seal, preview: pv };
    }
    if (this.compute < cost.compute) return { ok: false, reason: `算力不足（需要 ${cost.compute}）` };
    if (this.intel < cost.intel) return { ok: false, reason: `情报不足（需要 ${cost.intel}）` };
    return { ok: true, cost };
  }

  // 部署前预览（含路线变化）
  deployPreview(type, idx) {
    const chk = this.canDeploy(type, idx);
    let pv = null;
    if (this.type[idx] === CELL.NODE && TOWERS[type].place !== 'platform') pv = this.preview({ kind: 'isolate', idx });
    return { ...chk, routePreview: pv };
  }

  deploy(type, idx, facing = null) {
    const chk = this.canDeploy(type, idx);
    if (!chk.ok) { this.emit('denied', { ...chk, idx, action: 'deploy' }); return null; }
    const def = TOWERS[type];
    const cost = chk.cost;
    this.compute -= cost.compute; this.intel -= cost.intel;
    this.stats.spent += cost.compute;
    const st = towerStats(type, 1, null);
    const t = {
      id: this.nextId++, type, def, idx, c: idx % this.cols, r: (idx / this.cols) | 0,
      x: this.cx(idx), z: this.cz(idx), level: 1, branch: null, stats: st,
      hp: st.maxHp, maxHp: st.maxHp, shield: 0, shieldT: 0, encrypted: 0, jam: 0,
      cd: 0.2, skillCd: 0, facing, blocked: new Set(), load: 0, reserved: 0,
      invested: cost.compute, targetId: 0, aim: null, healIds: [], node: null, kills: 0, born: this.time,
    };
    this.towers.push(t);
    this.towerAt[idx] = t;
    this.towerById.set(t.id, t);
    if (this.type[idx] === CELL.NODE) {
      t.node = this.nodeAt[idx];
      this._isolate(t.node, { kind: 'tower', id: t.id }, 'deploy');
    }
    this.stats.built++;
    this.emit('deploy', { tower: t });
    return t;
  }

  canUpgrade(t, branch = null) {
    if (t.level >= 2) return { ok: false, reason: '已是最高等级' };
    const def = t.def;
    if (def.branches && !branch) return { ok: false, reason: '需要选择升级分支' };
    const cost = { compute: def.upgrade.cost, intel: def.upgrade.intel || 0 };
    if (this.compute < cost.compute) return { ok: false, reason: `算力不足（需要 ${cost.compute}）` };
    if (this.intel < cost.intel) return { ok: false, reason: `情报不足（需要 ${cost.intel}）` };
    return { ok: true, cost };
  }

  upgrade(t, branch = null) {
    const chk = this.canUpgrade(t, branch);
    if (!chk.ok) { this.emit('denied', { ...chk, idx: t.idx, action: 'upgrade' }); return false; }
    this.compute -= chk.cost.compute; this.intel -= chk.cost.intel;
    this.stats.spent += chk.cost.compute;
    t.invested += chk.cost.compute;
    const old = t.maxHp;
    t.level = 2;
    t.branch = branch;
    t.stats = towerStats(t.type, 2, branch);
    t.maxHp = t.stats.maxHp;
    t.hp += t.maxHp - old;
    this.emit('upgrade', { tower: t });
    return true;
  }

  refundOf(t) { return Math.floor(t.invested * REFUND); }

  remove(t) {
    if (!this.towerById.has(t.id)) return false;
    const refund = this.refundOf(t);
    this.compute += refund;
    this._removeTower(t);
    this.emit('remove', { tower: t, refund });
    return true;
  }

  canCast(t) {
    if (!t.def.skill) return { ok: false, reason: '该设备没有主动技能' };
    if (t.encrypted > 0) return { ok: false, reason: '设备被加密，无法释放技能' };
    if (t.skillCd > 0) return { ok: false, reason: `技能冷却中（${Math.ceil(t.skillCd)} 秒）` };
    return { ok: true };
  }

  castSkill(t) {
    const chk = this.canCast(t);
    if (!chk.ok) { this.emit('denied', { ...chk, idx: t.idx, action: 'skill' }); return false; }
    t.skillCd = t.stats.skillCd;
    if (t.type === 'honeypot') {
      const victims = this.enemies.filter((e) => !e.dead && !e.flying && (e.blockedBy === t.id || e.luredBy === t.id)
        || (!e.dead && !e.flying && Math.hypot(e.x - t.x, e.z - t.z) <= 1.3 && e.type !== 'trojan'));
      for (const e of victims) {
        e.stunT = Math.max(e.stunT, t.stats.stun);
        this.emit('stun', { enemy: e });
        if (t.stats.burst > 0) this.damageEnemy(e, t.stats.burst, { kind: 'aoe', towerId: t.id });
      }
      this.emit('skill', { tower: t, kind: 'trap', victims: victims.map((e) => e.id), burst: t.stats.burst > 0 });
    } else if (t.type === 'repair') {
      const list = [];
      for (const o of this.towers) {
        if (Math.hypot(o.x - t.x, o.z - t.z) > t.stats.range + 0.01) continue;
        o.shield = t.stats.shield; o.shieldT = t.stats.shieldT;
        if (o.encrypted > 0) { o.encrypted = 0; this.emit('cleanse', { tower: o }); }
        list.push(o.id);
      }
      this.emit('skill', { tower: t, kind: 'redundancy', victims: list });
    }
    return true;
  }

  _updateTowers(h) {
    for (const t of this.towers.slice()) {
      if (t.hp <= 0 || !this.towerById.has(t.id)) continue;
      if (t.encrypted > 0) t.encrypted = Math.max(0, t.encrypted - h);
      if (t.jam > 0) t.jam = Math.max(0, t.jam - h);
      if (t.shieldT > 0) { t.shieldT -= h; if (t.shieldT <= 0) { t.shieldT = 0; t.shield = 0; } }
      if (t.skillCd > 0) t.skillCd = Math.max(0, t.skillCd - h);
      if (t.stats.regen && t.hp < t.maxHp) t.hp = Math.min(t.maxHp, t.hp + t.stats.regen * h);
      const rate = t.jam > 0 ? 0.5 : 1;
      const active = t.encrypted <= 0;
      t.cd -= h * rate;
      switch (t.type) {
        case 'firewall': {
          if (!active || t.cd > 0 || !t.blocked.size) { if (!t.blocked.size) t.targetId = 0; break; }
          let best = null;
          for (const id of t.blocked) { const e = this.enemyById.get(id); if (e && !e.dead && (!best || e.remain < best.remain)) best = e; }
          if (!best) break;
          t.cd = t.stats.rate;
          t.targetId = best.id; t.aim = { x: best.x, z: best.z };
          this.emit('melee', { tower: t, enemy: best });
          this.damageEnemy(best, t.stats.dmg, { kind: 'melee', towerId: t.id });
          break;
        }
        case 'interceptor': {
          if (!active) { t.targetId = 0; break; }
          const tgt = this._interceptorTarget(t);
          if (tgt) { t.targetId = tgt.id; t.aim = { x: tgt.x, z: tgt.z }; }
          else t.targetId = 0;
          if (!tgt || t.cd > 0) break;
          t.cd = t.stats.rate;
          if (t.stats.pierce) this._pierce(t, tgt);
          else {
            this.shots.push({
              id: this.nextId++, kind: 'bolt', x: t.x, y: 0.95, z: t.z, sx: t.x, sz: t.z,
              target: tgt.id, speed: 9, dmg: t.stats.dmg, slow: t.stats.slow, tower: t.id, t: 0,
            });
            this.emit('shot', { kind: 'bolt', tower: t, enemy: tgt });
          }
          break;
        }
        case 'sandbox': {
          if (!active) break;
          const R = t.stats.range;
          let any = false;
          for (const e of this.enemies) {
            if (e.dead || e.flying) continue;
            const d = Math.hypot(e.x - t.x, e.z - t.z);
            if (d > R) continue;
            any = true;
            if (!e.revealed) {
              e.scan += h / t.stats.scan;
              if (e.scan >= 1) this._reveal(e, 'sandbox');
            }
          }
          if (any && t.cd <= 0) {
            t.cd = t.stats.rate;
            const hit = [];
            for (const e of this.enemies) {
              if (e.dead || e.flying) continue;
              if (Math.hypot(e.x - t.x, e.z - t.z) > R) continue;
              if (t.stats.mark) e.markT = t.stats.mark;
              hit.push(e.id);
              this.damageEnemy(e, t.stats.dmg, { kind: 'aoe', towerId: t.id });
            }
            this.emit('pulse', { tower: t, hit });
          }
          break;
        }
        case 'repair': {
          t.healIds = [];
          if (!active) break;
          const R = t.stats.range;
          const list = [];
          for (const o of this.towers) {
            if (o === t || o.hp >= o.maxHp) continue;
            if (Math.hypot(o.x - t.x, o.z - t.z) > R + 0.01) continue;
            list.push(o);
          }
          list.sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp);
          const n = Math.min(t.stats.targets, list.length);
          for (let k = 0; k < n; k++) {
            const o = list[k];
            o.hp = Math.min(o.maxHp, o.hp + t.stats.heal * rate * h);
            t.healIds.push(o.id);
          }
          break;
        }
        default: break;
      }
    }
  }

  _interceptorTarget(t) {
    const R = t.stats.range, half = t.stats.half * Math.PI / 180;
    const fx = Math.sin(t.facing || 0), fz = Math.cos(t.facing || 0);
    let best = null;
    for (const e of this.enemies) {
      if (e.dead || !e.revealed) continue;
      const dx = e.x - t.x, dz = e.z - t.z;
      const d = Math.hypot(dx, dz);
      if (d > R) continue;
      if (d > 0.35) {
        const cos = (dx * fx + dz * fz) / d;
        if (cos < Math.cos(half)) continue;
      }
      if (!best || e.remain < best.remain) best = e;
    }
    return best;
  }

  _pierce(t, tgt) {
    const dx = tgt.x - t.x, dz = tgt.z - t.z;
    const d = Math.hypot(dx, dz) || 1;
    const ux = dx / d, uz = dz / d;
    const R = t.stats.range;
    const hits = [];
    for (const e of this.enemies) {
      if (e.dead || !e.revealed) continue;
      const ex = e.x - t.x, ez = e.z - t.z;
      const along = ex * ux + ez * uz;
      if (along < 0 || along > R + 0.3) continue;
      const perp = Math.abs(ex * uz - ez * ux);
      if (perp > 0.42) continue;
      hits.push({ e, along });
    }
    hits.sort((a, b) => a.along - b.along);
    const chosen = hits.slice(0, t.stats.pierce);
    this.emit('pierce', { tower: t, x1: t.x + ux * R, z1: t.z + uz * R, hits: chosen.map((h) => h.e.id) });
    for (const h of chosen) this.damageEnemy(h.e, t.stats.dmg, { kind: 'single', towerId: t.id });
  }

  // ------------------------------------------------------------ 弹道
  _updateShots(h) {
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const s = this.shots[i];
      s.t += h;
      let tx, tz, ty;
      let target = null;
      if (s.kind === 'bolt') {
        target = this.enemyById.get(s.target);
        if (!target || target.dead) { this.shots.splice(i, 1); continue; }
        tx = target.x; tz = target.z; ty = target.flying ? FLY_Y : 0.3;
      } else {
        const tw = this.towerById.get(s.targetTower);
        if (!tw) { this.shots.splice(i, 1); continue; }
        tx = tw.x; tz = tw.z; ty = 0.6;
        target = tw;
      }
      const dx = tx - s.x, dy = ty - s.y, dz = tz - s.z;
      const d = Math.hypot(dx, dy, dz);
      const step = s.speed * h;
      if (d <= step + 0.12) {
        this.shots.splice(i, 1);
        if (s.kind === 'bolt') {
          this.emit('shotHit', { kind: 'bolt', x: tx, y: ty, z: tz, enemy: target });
          if (s.slow > 0) { target.slowT = Math.max(target.slowT, 1.6); target.slowF = s.slow; }
          this.damageEnemy(target, s.dmg, { kind: 'single', towerId: s.tower });
        } else {
          this.emit('shotHit', { kind: 'lock', x: tx, y: ty, z: tz, tower: target });
          this._damageTower(target, s.dmg, this.enemyById.get(s.src) || null, 'ranged');
          this._encrypt(target, s.encrypt);
        }
      } else {
        s.x += dx / d * step; s.y += dy / d * step; s.z += dz / d * step;
      }
    }
  }

  // ------------------------------------------------------------ 道具
  itemCells(kind, idx) {
    if (kind === 'downgrade') {
      const out = [];
      const c0 = idx % this.cols, r0 = (idx / this.cols) | 0;
      for (let r = Math.max(0, r0 - 2); r <= Math.min(this.rows - 1, r0 + 2); r++) {
        for (let c = Math.max(0, c0 - 2); c <= Math.min(this.cols - 1, c0 + 2); c++) {
          const i = r * this.cols + c;
          if ((this.type[i] === CELL.LINK || this.type[i] === CELL.OLD) && Math.hypot(c - c0, r - r0) <= ITEMS.downgrade.radius) out.push(i);
        }
      }
      return out;
    }
    return [idx];
  }

  canUseItem(kind, target) {
    const def = ITEMS[kind];
    if (this.state === 'won' || this.state === 'lost') return { ok: false, reason: '对局已结束' };
    if (this.itemCd[kind] > 0) return { ok: false, reason: `道具冷却中（${Math.ceil(this.itemCd[kind])} 秒）` };
    if (this[def.res] < def.cost) return { ok: false, reason: `${def.res === 'intel' ? '情报' : '算力'}不足（需要 ${def.cost}）` };
    if (kind === 'isolator') {
      if (target < 0 || this.type[target] !== CELL.NODE) return { ok: false, reason: '应急隔离器只能投放在交换节点上' };
      const node = this.nodeAt[target];
      if (node.device) return { ok: false, reason: '该节点已被隔离' };
      if (node.relock > 0) return { ok: false, reason: `节点刚恢复直通，${Math.ceil(node.relock)} 秒后才能再次隔离`, relock: true };
      const pv = this.preview({ kind: 'isolate', idx: target });
      if (!pv.ok) return { ok: false, reason: `会封死${pv.seal.label}`, seal: pv.seal, preview: pv };
      return { ok: true, preview: pv };
    }
    if (kind === 'downgrade') {
      const cells = this.itemCells(kind, target);
      if (!cells.length) return { ok: false, reason: '协议降级只能投放在链路上' };
      const pv = this.preview({ kind: 'slow', cells });
      return { ok: true, cells, preview: pv };
    }
    if (kind === 'restore') {
      if (!target || !this.towerById.has(target.id)) return { ok: false, reason: '请选择一座己方塔' };
      return { ok: true };
    }
    return { ok: false, reason: '未知道具' };
  }

  useItem(kind, target) {
    const chk = this.canUseItem(kind, target);
    if (!chk.ok) { this.emit('denied', { ...chk, idx: typeof target === 'number' ? target : (target ? target.idx : -1), action: 'item' }); return false; }
    const def = ITEMS[kind];
    this[def.res] -= def.cost;
    if (def.res === 'compute') this.stats.spent += def.cost;
    this.itemCd[kind] = def.cd;
    this.stats.items++;
    if (kind === 'isolator') {
      const node = this.nodeAt[target];
      const iso = { id: this.nextId++, node, hp: 150, maxHp: 150, t: 12, dur: 12 };
      this.isolators.push(iso);
      this._isolate(node, { kind: 'item', ref: iso }, 'item');
      this.emit('item', { kind, node, iso });
    } else if (kind === 'downgrade') {
      const cells = chk.cells;
      for (const c of cells) this.slow[c]++;
      this.zones.push({ id: this.nextId++, cells, t: def.dur, dur: def.dur });
      this.recompute('slow');
      this.emit('item', { kind, cells });
    } else if (kind === 'restore') {
      const t = target;
      t.hp = Math.min(t.maxHp, t.hp + t.maxHp * 0.5);
      if (t.encrypted > 0) { t.encrypted = 0; this.emit('cleanse', { tower: t }); }
      this.emit('item', { kind, tower: t });
    }
    return true;
  }

  _destroyIsolator(iso, src) {
    const i = this.isolators.indexOf(iso);
    if (i < 0) return;
    this.isolators.splice(i, 1);
    this.emit('isolatorDown', { iso, node: iso.node, src });
    this._release(iso.node, 'isolator');
  }

  _updateZones(h) {
    for (const k in this.itemCd) if (this.itemCd[k] > 0) this.itemCd[k] = Math.max(0, this.itemCd[k] - h);
    for (let i = this.zones.length - 1; i >= 0; i--) {
      const z = this.zones[i];
      z.t -= h;
      if (z.t > 0) continue;
      this.zones.splice(i, 1);
      for (const c of z.cells) this.slow[c] = Math.max(0, this.slow[c] - 1);
      this.recompute('slowEnd');
      this.emit('zoneEnd', { zone: z });
    }
    for (let i = this.isolators.length - 1; i >= 0; i--) {
      const iso = this.isolators[i];
      iso.t -= h;
      if (iso.t <= 0) this._destroyIsolator(iso, null);
    }
  }

  // ------------------------------------------------------------ 主循环
  update(dt) {
    let left = dt;
    while (left > 1e-9) {
      const h = Math.min(MAX_STEP, left);
      this._step(h);
      left -= h;
    }
  }

  _step(h) {
    this.time += h;
    if (this.state === 'won' || this.state === 'lost') return;
    if (this.state === 'running') {
      this._income += 3.0 * h;
      if (this._income >= 1) { const k = Math.floor(this._income); this.compute += k; this.stats.earned += k; this._income -= k; }
    }
    this._updateWaves(h);
    this._updateZones(h);
    this._updateHazards(h);
    this._updateNodes(h);
    this._updateEnemies(h);
    this._updateTowers(h);
    this._updateShots(h);
    // 清理
    if (this.enemies.some((e) => e.dead)) {
      for (const e of this.enemies) if (e.dead) this.enemyById.delete(e.id);
      this.enemies = this.enemies.filter((e) => !e.dead);
    }
    if (this.core <= 0 && this.state !== 'lost') {
      this.core = 0;
      this.state = 'lost';
      this.emit('lost', {});
    }
  }

  // ------------------------------------------------------------ 演示 / 调试用：布置局面
  setup(sc) {
    const g = this;
    if (sc.compute != null) g.compute = sc.compute;
    if (sc.intel != null) g.intel = sc.intel;
    if (sc.core != null) g.core = sc.core;
    for (const tw of sc.towers || []) {
      const keepC = g.compute, keepI = g.intel;
      g.compute = 9999; g.intel = 99;
      const t = g.deploy(tw.type, tw.idx, tw.facing ?? null);
      g.compute = keepC; g.intel = keepI;
      if (!t) throw new Error('演示布局失败：' + tw.type + ' @' + tw.idx);
      if (tw.level === 2) {
        g.compute = 9999; g.intel = 99;
        g.upgrade(t, tw.branch || null);
        g.compute = keepC; g.intel = keepI;
      }
      if (tw.hp != null) t.hp = Math.min(t.maxHp, tw.hp);
      t.invested = 0;
    }
    for (const it of sc.items || []) {
      const keepC = g.compute, keepI = g.intel;
      g.compute = 9999; g.intel = 99;
      g.useItem(it.kind, it.target);
      g.compute = keepC; g.intel = keepI;
      g.itemCd[it.kind] = 0;
    }
    for (const nd of sc.nodes || []) { const node = g.nodeAt[nd.idx]; if (nd.relock) node.relock = nd.relock; }
    if (sc.wave != null) { g.startWave(sc.wave); }
    for (const sp of sc.spawns || []) {
      const e = g.spawnEnemy(sp.t, sp.e, { hpMul: sp.hpMul, at: sp.at });
      if (sp.hp != null) e.hp = Math.min(e.maxHp, sp.hp);
      if (sp.revealed != null) e.revealed = sp.revealed;
      e.spawnT = 0;
    }
    if (sc.breakT != null) g.breakT = sc.breakT;
    if (sc.skip) {
      const n = Math.round(sc.skip / MAX_STEP);
      for (let i = 0; i < n; i++) g._step(MAX_STEP);
      for (const e of g.enemies) { e.spawnT = 0; }
    }
    for (const sp of sc.spawnsAfter || []) {
      const e = g.spawnEnemy(sp.t, sp.e, { hpMul: sp.hpMul, at: sp.at });
      if (sp.hp != null) e.hp = Math.min(e.maxHp, sp.hp);
      e.spawnT = 0;
    }
    g.events.length = 0;
  }
}

export { MAPS, TOWERS, ENEMIES, BOSSES, ITEMS, CELL };
