// 战斗模拟。固定步长、带种子随机数，不依赖渲染与真实时间；所有结果由步进次数决定。
import { getMap, parseMap, computeField, tracePath } from './maps.js';
import { WAVES } from './waves.js';
import { TOWERS, ENEMIES, ITEMS, RULES, TERR, towerStats } from './data.js';

export const STEP = 1 / 60;
const TAU = Math.PI * 2;
export const angDiff = (a, b) => { let d = (a - b) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
export function mulberry(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

export class Sim {
  constructor(mapId, opt = {}) {
    const def = getMap(mapId);
    this.map = def; this.g = parseMap(def); this.opt = opt;
    this.rng = mulberry(opt.seed ?? 20260 + def.index * 77);
    this.waves = WAVES[mapId].list; this.hpk = WAVES[mapId].hpk; this.income = getMap(mapId).income || RULES.income;
    this.time = 0; this.nid = 1; this.version = 0;
    this.compute = def.start.compute; this.intel = def.start.intel; this.integrity = RULES.integrity;
    this.towers = []; this.enemies = []; this.shots = []; this.zones = []; this.towerAt = new Map();
    this.nodes = this.g.nodes.map(c => ({ key: c.key, name: c.name, cell: c.i, x: c.x, y: c.y, by: null, tower: null, iso: null, resid: 0, cool: 0, hold: 0, openedAt: -99, isolatedAt: -99 }));
    this.nodeAt = new Map(this.nodes.map(n => [n.cell, n]));
    this.downs = []; this.holes = []; this.warns = [];
    this.itemCd = { isolator: 0, downgrade: 0, backup: 0 };
    this.wave = 0; this.phase = 'prep'; this.timer = 0; this.queue = []; this.waveClock = 0;
    this.events = []; this.log = [];
    this.legacySet = new Set(this.g.cells.filter(c => c.legacy).map(c => c.i));
    this.stats = { kills: {}, killTotal: 0, leaks: 0, leakBy: {}, built: 0, lost: 0, sold: 0, earned: 0, spent: 0, intelEarned: 0, intelSpent: 0, reroutes: 0, isolations: 0, opened: 0, damage: {}, healed: 0, shielded: 0, taken: 0, skills: 0, items: 0, reveals: 0, bossTime: 0, perWave: [] };
    this.seen = new Set();
    this.airExit = {};
    for (const e of this.g.entries) this.airExit[e.key] = this.g.exits.slice().sort((a, b) => Math.hypot(a.x - e.x, a.y - e.y) - Math.hypot(b.x - e.x, b.y - e.y))[0];
    this.recompute('init');
  }

  // ---------- 通行与路线 ----------
  isLegacy(i) { if (this.legacySet.has(i)) return true; for (const d of this.downs) if (d.cells.has(i)) return true; return false; }
  blockedSet() {
    const s = new Set();
    for (const n of this.nodes) if (n.by) s.add(n.cell);
    for (const h of this.holes) for (const c of h.cells) s.add(c);
    return s;
  }
  costFn(extraLegacy) { return i => (this.isLegacy(i) || (extraLegacy && extraLegacy.has(i))) ? 2 : 1; }
  recompute(cause, info = {}) {
    const old = this.routes;
    this.blocked = this.blockedSet();
    this.field = computeField(this.g, this.blocked, this.costFn());
    this.routes = {};
    for (const e of this.g.entries) {
      const path = tracePath(this.g, this.field, e.i);
      this.routes[e.key] = { key: e.key, path, cost: this.field.dist[e.i], exit: path ? this.g.cells[path[path.length - 1]].key : null };
    }
    this.version++;
    for (const n of this.nodes) {
      n.siege = null;
      if (n.by === 'tower' || n.by === 'isolator') {
        const src = this.g.nb[n.cell].filter(j => !this.blocked.has(j));
        n.siege = computeField(this.g, this.blocked, () => 1, src, ENEMIES.flood.siege + 1);
      }
    }
    for (const t of this.towers) if (t.type === 'honeypot') this.lureField(t);
    if (!old) return;
    const changed = this.g.entries.map(e => e.key).filter(k => !old[k].path || !this.routes[k].path || old[k].path.join() !== this.routes[k].path.join());
    if (changed.length) {
      this.stats.reroutes++;
      this.emit('reroute', { changed, cause, old: Object.fromEntries(changed.map(k => [k, old[k]])), now: this.routes, ...info });
      for (const k of changed) { const a = old[k], b = this.routes[k]; if (a.path && b.path) this.note('route', `${k} 路由收敛：${a.path.length - 1} → ${b.path.length - 1} 跳${a.exit !== b.exit ? `，出口改为${this.map.exits[b.exit].name}` : ''}`); }
    }
  }
  lureField(t) { t.field = computeField(this.g, this.blocked, () => 1, [t.cell], t.st.lure + 1.2); }
  // 预览通行变化。change: {block:[], unblock:[], legacy:Set}
  preview(change = {}) {
    const b = this.blockedSet();
    for (const c of change.unblock || []) b.delete(c);
    for (const c of change.block || []) b.add(c);
    const f = computeField(this.g, b, this.costFn(change.legacy));
    const routes = {}, sealed = [];
    for (const e of this.g.entries) {
      const path = tracePath(this.g, f, e.i), cur = this.routes[e.key];
      if (!path) sealed.push({ kind: 'entry', key: e.key, name: e.name, x: e.x, y: e.y });
      routes[e.key] = { key: e.key, path, cost: f.dist[e.i], exit: path ? this.g.cells[path[path.length - 1]].key : null, changed: !path || !cur.path || path.join() !== cur.path.join() };
    }
    for (const en of this.enemies) {
      if (en.fly || en.dead) continue;
      if (!(f.dist[en.c] < Infinity) && !(en.n >= 0 && f.dist[en.n] < Infinity)) sealed.push({ kind: 'enemy', id: en.id, name: ENEMIES[en.type].name, x: en.x, y: en.z });
    }
    return { routes, sealed, ok: !sealed.length };
  }

  // ---------- 事件 ----------
  emit(type, d = {}) { d.type = type; d.time = this.time; this.events.push(d); }
  note(kind, text) { this.log.push({ time: this.time, wave: this.wave, kind, text }); this.emit('log', { kind, text }); }
  drain() { const e = this.events; this.events = []; return e; }

  // ---------- 资源 ----------
  gain(c, why) { this.compute += c; this.stats.earned += c; if (why) this.emit('gain', { res: 'compute', n: c, why }); }
  gainIntel(n, why, at) { this.intel += n; this.stats.intelEarned += n; this.emit('gain', { res: 'intel', n, why, at }); }
  afford(cost) { if (cost.compute && this.compute < cost.compute) return '算力不足'; if (cost.intel && this.intel < cost.intel) return '情报不足'; return null; }
  pay(cost) { if (cost.compute) { this.compute -= cost.compute; this.stats.spent += cost.compute; } if (cost.intel) { this.intel -= cost.intel; this.stats.intelSpent += cost.intel; } }

  // ---------- 部署 ----------
  placeCost(type, cell) { const c = { compute: TOWERS[type].cost }; if (this.g.cells[cell]?.t === 'N') c.intel = RULES.isolateIntel; return c; }
  canPlace(type, cell) {
    const c = this.g.cells[cell]; if (!c) return { ok: false, why: '超出网络范围' };
    const fail = (why, x = {}) => ({ ok: false, why, ...x });
    const isNode = c.t === 'N';
    const want = TERR[type];
    if (!want.includes(c.t)) return fail(`${TOWERS[type].name}只能部署在${TOWERS[type].place.split(' · ').slice(0, type === 'firewall' ? 2 : 1).join('或')}`, { code: 'terrain' });
    if (this.towerAt.has(cell)) return fail('这一格已有设备', { code: 'occupied' });
    if (this.holes.some(h => h.cells.includes(cell))) return fail('这一格当前不可用', { code: 'hole' });
    let pv = null;
    if (isNode) {
      const n = this.nodeAt.get(cell);
      if (n.by) return fail('节点已处于隔离状态', { code: 'isolated' });
      if (n.cool > 0) return fail(`节点重新协商中，${Math.ceil(n.cool)} 秒后可再次隔离`, { code: 'cooldown' });
      pv = this.preview({ block: [cell] });
      if (!pv.ok) return fail(this.sealText(pv.sealed), { code: 'sealed', preview: pv });
    }
    const cost = this.placeCost(type, cell), a = this.afford(cost);
    if (a) return fail(a, { code: 'poor', preview: pv, cost });
    return { ok: true, preview: pv, cost };
  }
  sealText(s) { const e = s.filter(q => q.kind === 'entry').map(q => q.key); const m = s.filter(q => q.kind === 'enemy').length; return e.length ? `会封死入口 ${e.join('、')}，业务必须保持连通` : `会困住 ${m} 个地面目标，业务必须保持连通`; }
  place(type, cell, dir = 0, opt = {}) {
    const chk = opt.free ? { ok: true, cost: {} } : this.canPlace(type, cell);
    if (!chk.ok) { this.emit('deny', { why: chk.why, code: chk.code, cell, preview: chk.preview }); return null; }
    this.pay(chk.cost);
    const c = this.g.cells[cell], st = towerStats(type, opt.level || 1, opt.branch);
    const t = {
      id: this.nid++, type, cell, x: c.x, y: c.y, z: c.y, level: opt.level || 1, branch: opt.branch || null, st, hp: st.hp, maxHp: st.hp, dir, aim: dir,
      node: c.t === 'N', onLink: c.t === '#', cd: 0.4, skillCd: 0, enc: 0, encImm: 0, shield: 0, shieldMax: 0, shieldT: 0, storm: 0, used: 0, held: [], heal: [], lastHit: -99,
      invested: TOWERS[type].cost, born: this.time, kills: 0, dmg: 0, healed: 0, target: null, charge: 0, chargeT: null,
    };
    if (opt.hp) t.hp = t.maxHp * opt.hp;
    this.towers.push(t); this.towerAt.set(cell, t);
    if (!opt.free) this.stats.built++;
    this.emit('place', { tower: t, free: !!opt.free });
    if (t.node) {
      const n = this.nodeAt.get(cell); n.by = 'tower'; n.tower = t; n.isolatedAt = this.time; n.hold = 0; this.stats.isolations++;
      this.emit('isolate', { node: n, by: type }); this.note('node', `${n.name}进入隔离，由${TOWERS[type].name}接管`);
      this.recompute('isolate', { cell });
    } else if (type === 'honeypot') this.lureField(t);
    return t;
  }
  upgradeCost(t, branch) { if (t.level >= 2) return null; const d = TOWERS[t.type]; return (d.branches ? d.branches[branch || 'a'] : d.levels[1]).up; }
  upgrade(id, branch) {
    const t = this.tower(id); if (!t || t.level >= 2) return false;
    if (!TOWERS[t.type].branches) branch = null; else if (!TOWERS[t.type].branches[branch]) return false;
    const cost = this.upgradeCost(t, branch), a = this.afford(cost);
    if (a) { this.emit('deny', { why: a, code: 'poor', cell: t.cell }); return false; }
    this.pay(cost); t.invested += cost.compute || 0;
    const r = t.hp / t.maxHp; t.level = 2; t.branch = branch || null; t.st = towerStats(t.type, 2, branch);
    t.maxHp = t.st.hp; t.hp = Math.min(t.maxHp, r * t.maxHp + (t.maxHp * (1 - r)) * 0.35); t.upAt = this.time;
    if (t.type === 'honeypot') this.lureField(t);
    this.emit('upgrade', { tower: t }); this.note('build', `${TOWERS[t.type].name}升级为“${t.st.name}”`);
    return true;
  }
  refundOf(t) { return Math.floor(t.invested * RULES.refund * Math.max(0.3, t.hp / t.maxHp)); }
  canRemove(id) { const t = this.tower(id); if (!t) return { ok: false }; if (t.node) { const p = this.preview({ unblock: [t.cell] }); return { ok: p.ok, preview: p }; } return { ok: true }; }
  remove(id) {
    const t = this.tower(id); if (!t) return false;
    const r = this.refundOf(t); this.gain(r, 'sell'); this.stats.sold++;
    this.emit('remove', { tower: t, refund: r }); this.dropTower(t, 'remove'); return true;
  }
  tower(id) { return this.towers.find(t => t.id === id && !t.dead); }
  dropTower(t, why) {
    t.dead = true; this.towers.splice(this.towers.indexOf(t), 1); this.towerAt.delete(t.cell);
    for (const e of this.enemies) { if (e.blockedBy === t) this.release(e); if (e.lured === t) { e.lured = null; e.engaged = null; } }
    if (t.node) {
      const n = this.nodeAt.get(t.cell); n.tower = null;
      if (why === 'dead' && t.st.failClosed) { n.by = 'residual'; n.resid = t.st.failClosed; this.emit('residual', { node: n }); this.note('node', `${n.name}失效闭锁，保持隔离 ${t.st.failClosed} 秒`); this.recompute('residual'); }
      else this.openNode(n, why);
    }
  }
  openNode(n, why) {
    n.by = null; n.iso = null; n.resid = 0; n.cool = RULES.nodeCooldown; n.openedAt = this.time; this.stats.opened++;
    this.emit('open', { node: n, why }); this.note('node', `${n.name}${{ dead: '守备被摧毁，设备旁路直通', remove: '解除隔离，恢复直通', expire: '应急隔离到期，恢复直通', isoDead: '应急隔离器被冲毁，旁路直通', residual: '闭锁结束，恢复直通' }[why] || '恢复直通'}`);
    this.recompute('open', { cell: n.cell, why });
  }

  // ---------- 技能与道具 ----------
  canSkill(t) { if (!TOWERS[t.type].skill) return '没有主动技能'; if (t.enc > 0) return '塔被加密，无法释放技能'; if (t.skillCd > 0) return `冷却中，还需 ${Math.ceil(t.skillCd)} 秒`; return null; }
  skill(id) {
    const t = this.tower(id); if (!t) return false; const w = this.canSkill(t);
    if (w) { this.emit('deny', { why: w, code: 'skill', cell: t.cell }); return false; }
    t.skillCd = t.st.cd; t.skillAt = this.time; this.stats.skills++;
    if (t.type === 'honeypot') {
      const hit = [];
      for (const e of this.enemies) {
        if (e.fly || e.dead) continue;
        if (e.lured === t || e.blockedBy === t || Math.hypot(e.x - t.x, e.z - t.z) < 1.7) {
          e.trap = Math.max(e.trap, ENEMIES[e.type].boss ? t.st.trap / 2 : t.st.trap); if (t.st.vuln) { e.vuln = t.st.vuln; e.vulnT = e.trap; } this.reveal(e, 'trap'); hit.push(e.id);
        }
      }
      this.emit('trap', { tower: t, ids: hit });
    } else {
      const ids = [];
      for (const o of this.towers) if (Math.hypot(o.x - t.x, o.z - t.z) <= t.st.range + 0.01) {
        const v = t.st.shield * (o.storm > 0 ? 0.35 : 1); o.shield = Math.max(o.shield, v); o.shieldMax = Math.max(v, o.shield); o.shieldT = t.st.shieldTime; this.stats.shielded += v;
        if (o.enc > 0) this.emit('decrypt', { tower: o }); o.enc = 0; o.encImm = 2; ids.push(o.id);
      }
      this.emit('failover', { tower: t, ids });
    }
    return true;
  }
  cellsIn(x, y, r) { return this.g.cells.filter(c => c.pass && Math.hypot(c.x - x, c.y - y) <= r).map(c => c.i); }
  canItem(kind, cell) {
    const it = ITEMS[kind], c = this.g.cells[cell], fail = (why, x = {}) => ({ ok: false, why, ...x });
    if (!c) return fail('超出网络范围');
    if (this.itemCd[kind] > 0) return fail(`冷却中，还需 ${Math.ceil(this.itemCd[kind])} 秒`, { code: 'cooldown' });
    let pv = null, cells = null;
    if (kind === 'isolator') {
      if (c.t !== 'N') return fail('应急隔离器只能插入直通的交换节点', { code: 'terrain' });
      const n = this.nodeAt.get(cell); if (n.by) return fail('节点已处于隔离状态', { code: 'isolated' });
      if (n.cool > 0) return fail(`节点重新协商中，${Math.ceil(n.cool)} 秒后可再次隔离`, { code: 'cooldown' });
      pv = this.preview({ block: [cell] }); if (!pv.ok) return fail(this.sealText(pv.sealed), { code: 'sealed', preview: pv });
    } else if (kind === 'downgrade') {
      if (!c.pass) return fail('需要以链路为中心投放', { code: 'terrain' });
      cells = this.cellsIn(c.x, c.y, it.radius); pv = this.preview({ legacy: new Set(cells) });
    } else {
      const t = this.towerAt.get(cell); if (!t) return fail('需要选择一座塔', { code: 'terrain' });
      if (t.hp >= t.maxHp - 1 && t.enc <= 0) return fail('这座塔没有受损，也没有被加密', { code: 'full' });
    }
    const a = this.afford(it.cost); if (a) return fail(a, { code: 'poor', preview: pv, cells });
    return { ok: true, preview: pv, cells };
  }
  useItem(kind, cell, opt = {}) {
    const chk = this.canItem(kind, cell); if (!chk.ok && !opt.free) { this.emit('deny', { why: chk.why, code: chk.code, cell, preview: chk.preview }); return false; }
    const it = ITEMS[kind], c = this.g.cells[cell]; if (!opt.free) { this.pay(it.cost); this.itemCd[kind] = it.cd; this.stats.items++; }
    if (kind === 'isolator') {
      const n = this.nodeAt.get(cell); n.by = 'isolator'; n.iso = { hp: it.hp, maxHp: it.hp, t: it.time, max: it.time, lastHit: -99 }; n.isolatedAt = this.time; this.stats.isolations++;
      this.emit('item', { kind, cell, x: c.x, y: c.y, node: n }); this.emit('isolate', { node: n, by: 'isolator' }); this.note('item', `应急隔离器接入${n.name}，有效 ${it.time} 秒`);
      this.recompute('isolate', { cell });
    } else if (kind === 'downgrade') {
      const d = { id: this.nid++, x: c.x, y: c.y, r: it.radius, t: it.time, max: it.time, cells: new Set(chk.cells || this.cellsIn(c.x, c.y, it.radius)) };
      this.downs.push(d); this.emit('item', { kind, cell, x: c.x, y: c.y, down: d }); this.note('item', `协议降级生效，${d.cells.size} 段链路改用旧协议`);
      this.recompute('downgrade', { cell });
    } else {
      const t = this.towerAt.get(cell), v = Math.min(t.maxHp - t.hp, t.maxHp * it.ratio); t.hp += v; if (t.enc > 0) this.emit('decrypt', { tower: t }); t.enc = 0; t.encImm = 2; this.stats.healed += v;
      this.emit('item', { kind, cell, x: c.x, y: c.y, tower: t, n: v }); this.note('item', `备份还原：${TOWERS[t.type].name}恢复 ${Math.round(v)} 点生命`);
    }
    return true;
  }

  // ---------- 波次 ----------
  waveInfo(i) { return this.waves[i] || null; }
  startWave() {
    if (this.phase !== 'prep' && this.phase !== 'break') return false;
    if (this.wave >= this.waves.length) return false;
    if (this.phase === 'break' && this.timer > 1) { const b = Math.round(this.timer * RULES.callBonus); this.gain(b, 'call'); }
    this.wave++; this.phase = 'combat'; this.waveClock = 0; this.timer = 0;
    const w = this.waves[this.wave - 1]; this.queue = [];
    for (const g of w.groups) for (let i = 0; i < g.n; i++) this.queue.push({ at: g.at + i * g.gap, e: g.e, gate: g.gate });
    this.queue.sort((a, b) => a.at - b.at);
    this.emit('wave', { n: this.wave, total: this.waves.length, wave: w, boss: w.groups.some(g => ENEMIES[g.e].boss) });
    this.note('wave', `第 ${this.wave} 波：${w.title}`);
    return true;
  }
  scale(w = this.wave) { return 1 + this.hpk * Math.max(0, w - 1); }
  spawn(type, gate, opt = {}) {
    const d = ENEMIES[type], en = this.g.entries.find(e => e.key === gate) || this.g.entries[0];
    const hp = Math.round(d.hp * (d.boss ? 1 : this.scale(opt.wave ?? this.wave)) * (opt.hpMul || 1));
    const e = {
      id: this.nid++, type, gate: en.key, hp, maxHp: hp, shield: 0, shieldMax: 0, c: opt.cell ?? en.i, n: -1, t: 0, x: en.x, z: en.y, px: en.x, pz: en.y,
      lane: opt.lane ?? (this.rng() - 0.5) * 0.44, ox: 0, oz: 0, face: 0, fly: !!d.fly, boss: !!d.boss, speed: d.speed * (0.94 + this.rng() * 0.12), cd: this.rng() * 0.8 + 0.3, wind: 0,
      disguised: !!d.disguise, revealed: 0, scan: 0, slow: 0, slowT: 0, weak: 0, weakT: 0, trap: 0, vuln: 0, vulnT: 0, blockedBy: null, lured: null, engaged: null, skip: null, siege: null, fv: -1, field: null,
      copied: !!opt.copy, copy: !!opt.copy, born: this.time, phase: 0, moving: true, dist: 0, castT: 0, timers: {}, lastHit: -99, atkAt: -99,
    };
    if (e.fly) { const o = this.airExit[en.key]; e.ax = en.x; e.az = en.y; e.bx = o.x; e.bz = o.y; e.len = Math.hypot(o.x - en.x, o.y - en.y); e.exitKey = o.key; e.prog = opt.prog || 0; }
    else if (opt.t) { e.t = opt.t; }
    const cell = this.g.cells[e.c]; if (!e.fly) { e.x = cell.x; e.z = cell.y; } else { e.x = e.ax + (e.bx - e.ax) * (e.prog / e.len); e.z = e.az + (e.bz - e.az) * (e.prog / e.len); e.face = Math.atan2(e.bx - e.ax, e.bz - e.az); }
    e.px = e.x; e.pz = e.z;
    if (opt.at) { const o = opt.at; e.c = o.c; e.n = o.n; e.t = o.t; e.x = e.px = o.x; e.z = e.pz = o.z; e.ox = o.ox; e.oz = o.oz; e.face = o.face; e.hx = o.hx; e.hz = o.hz; }
    if (d.boss) { e.timers = { surge: 7, hole: 7, storm: 4, brood: 3, lock: 4 }; }
    this.enemies.push(e);
    const first = !this.seen.has(type); this.seen.add(type);
    this.emit('spawn', { enemy: e, first: first && !e.disguised, firstRaw: first, copy: !!opt.copy, boss: e.boss });
    if (e.boss) this.note('boss', `${d.name}进入网络，来源入口 ${en.key}`);
    return e;
  }

  // ---------- 主步进 ----------
  step(dt = STEP) {
    if (this.phase === 'won' || this.phase === 'lost') { this.time += dt; this.savePrev(); this.updateShots(dt); return; }
    this.time += dt; this.savePrev();
    if (!this.opt.noIncome && this.phase !== 'prep') { this.compute += this.income * dt; this.stats.earned += this.income * dt; }
    for (const k in this.itemCd) if (this.itemCd[k] > 0) this.itemCd[k] = Math.max(0, this.itemCd[k] - dt);
    this.updateWaves(dt); this.updateTerrain(dt); this.updateLures(dt);
    for (const e of this.enemies.slice()) if (!e.dead) this.updateEnemy(e, dt);
    for (const t of this.towers.slice()) if (!t.dead) this.updateTower(t, dt);
    this.updateShots(dt); this.updateZones(dt);
    if (this.enemies.some(e => e.dead)) this.enemies = this.enemies.filter(e => !e.dead);
  }
  savePrev() { for (const e of this.enemies) { e.px = e.x; e.pz = e.z; } }
  updateWaves(dt) {
    if (this.phase === 'combat') {
      this.waveClock += dt;
      while (this.queue.length && this.queue[0].at <= this.waveClock) { const q = this.queue.shift(); this.spawn(q.e, q.gate); }
      if (!this.queue.length && !this.enemies.some(e => !e.dead) && !this.opt.endless) {
        this.stats.perWave.push({ wave: this.wave, integrity: this.integrity, time: this.waveClock });
        if (this.wave >= this.waves.length) { this.phase = 'won'; this.emit('end', { win: true }); this.note('wave', '全部波次结束，中枢保持在线'); return; }
        this.phase = 'break'; this.timer = RULES.intermission; const c = 40 + this.wave * 5;
        this.gain(c, 'wave'); this.gainIntel(RULES.waveIntel, 'wave'); this.emit('waveClear', { n: this.wave, compute: c, intel: RULES.waveIntel });
      }
    } else if (this.phase === 'break') { this.timer -= dt; if (this.timer <= 0) { this.timer = 0; this.startWave(); } }
  }
  updateTerrain(dt) {
    const fighting = this.enemies.some(e => !e.fly && !e.dead);
    for (const n of this.nodes) {
      if (n.cool > 0) { n.cool -= dt; if (n.cool <= 0) { n.cool = 0; this.emit('nodeReady', { node: n }); } }
      if (n.by === 'isolator') { n.iso.t -= dt; if (n.iso.t <= 0) this.openNode(n, 'expire'); }
      else if (n.by === 'residual') { n.resid -= dt; if (n.resid <= 0) this.openNode(n, 'residual'); }
      else if (n.by === 'tower' && fighting) { n.hold += dt; if (n.hold >= RULES.holdIntelEvery) { n.hold -= RULES.holdIntelEvery; this.gainIntel(1, 'hold', { x: n.x, y: n.y }); } }
    }
    let ch = null;
    for (const d of this.downs) { d.t -= dt; if (d.t <= 0) { d.dead = true; ch = 'downgradeEnd'; this.emit('downEnd', { down: d }); } }
    if (ch) this.downs = this.downs.filter(d => !d.dead);
    for (const h of this.holes) { h.t -= dt; if (h.t <= 0) { h.dead = true; ch = h.kind === 'lock' ? 'lockEnd' : 'holeEnd'; this.emit('holeEnd', { hole: h }); this.note('boss', h.kind === 'lock' ? '运维环锁死段解除' : '路由黑洞消退'); } }
    if (this.holes.some(h => h.dead)) this.holes = this.holes.filter(h => !h.dead);
    if (ch) this.recompute(ch);
    for (const w of this.warns) { w.t -= dt; }
    this.warns = this.warns.filter(w => w.t > 0 && !w.dead);
  }

  // ---------- 蜜罐引诱 ----------
  updateLures(dt) {
    for (const t of this.towers) { if (t.type === 'firewall' || t.type === 'honeypot') { t.held = t.held.filter(e => !e.dead && (e.blockedBy === t || e.lured === t)); t.used = t.held.reduce((s, e) => s + ENEMIES[e.type].weight, 0); } }
    this.lureT = (this.lureT || 0) - dt; if (this.lureT > 0) return; this.lureT = 0.2;
    for (const t of this.towers) {
      if (t.type !== 'honeypot') continue;
      const list = this.enemies.filter(e => !e.dead && !e.fly && !e.boss && !e.lured && !e.blockedBy && !e.disguised && (ENEMIES[e.type].melee || ENEMIES[e.type].ranged) && e.type !== 'packer' && t.field.dist[e.t > 0.5 && e.n >= 0 ? e.n : e.c] <= t.st.lure + 1e-6)
        .sort((a, b) => t.field.dist[a.c] - t.field.dist[b.c]);
      for (const e of list) { const w = ENEMIES[e.type].weight; if (t.used + w > t.st.cap) continue; e.lured = t; e.siege = null; e.skip = null; t.held.push(e); t.used += w; this.emit('lure', { enemy: e, tower: t }); }
    }
  }
  release(e) { e.blockedBy = null; e.wind = 0; e.slot = null; }
  tryBlock(e, t) {
    if (e.boss || e.skip === t.id || t.dead) return false;
    const w = ENEMIES[e.type].weight; const mine = e.lured === t;
    if (!mine && t.used + w > t.st.cap) { if (e.skip !== t.id) { e.skip = t.id; this.emit('pass', { enemy: e, tower: t }); } return false; }
    e.blockedBy = t; if (!mine) { t.held.push(e); t.used += w; }
    const taken = new Set(t.held.filter(o => o !== e && o.slot != null).map(o => o.slot)); let s = 0; while (taken.has(s)) s++; e.slot = s;
    this.reveal(e, 'block'); this.emit('block', { enemy: e, tower: t }); return true;
  }
  reveal(e, why) {
    if (e.disguised) { e.disguised = false; e.revealAt = this.time; this.stats.reveals++; this.emit('reveal', { enemy: e, why }); }
    if (ENEMIES[e.type].stealth && e.phase === 0) { if (e.revealed <= 0) this.emit('reveal', { enemy: e, why, stealth: true }); e.revealed = RULES.revealHold; }
  }
  hidden(e) { return e.disguised || (ENEMIES[e.type].stealth && e.phase === 0 && e.revealed <= 0); }

  // ---------- 敌人 ----------
  remain(e) { if (e.fly) return e.len - e.prog; const f = this.field.dist; if (e.n >= 0) { const a = f[e.n] + (1 - e.t), b = f[e.c] + e.t; return Math.min(a, b); } return f[e.c]; }
  physCell(e) { return e.n >= 0 && e.t > 0.5 ? e.n : e.c; }
  updateEnemy(e, dt) {
    const d = ENEMIES[e.type];
    if (e.slowT > 0) { e.slowT -= dt; if (e.slowT <= 0) e.slow = 0; } if (e.weakT > 0) { e.weakT -= dt; if (e.weakT <= 0) e.weak = 0; }
    if (e.vulnT > 0) { e.vulnT -= dt; if (e.vulnT <= 0) e.vuln = 0; } if (e.revealed > 0) { e.revealed -= dt; if (e.revealed <= 0 && d.stealth && e.phase === 0) this.emit('hide', { enemy: e }); }
    if (e.scanTouch) e.scanTouch = false; else if (e.scan > 0) e.scan = Math.max(0, e.scan - dt * 0.5);
    if (e.trap > 0) { e.trap -= dt; e.moving = false; if (e.trap <= 0) this.emit('untrap', { enemy: e }); return; }
    if (e.fly) {
      e.moving = true; e.prog += e.speed * (1 - e.slow) * dt; const k = e.prog / e.len; e.x = e.ax + (e.bx - e.ax) * k; e.z = e.az + (e.bz - e.az) * k;
      if (e.prog >= e.len) this.leak(e, e.exitKey); return;
    }
    const pc = this.physCell(e), legacy = this.isLegacy(pc);
    if (legacy) this.reveal(e, 'legacy');
    if (e.boss) this.updateBoss(e, d, dt);
    if (e.dead) return;
    // 目标地形场
    let field = this.field; e.goal = null;
    if (e.lured) { field = e.lured.field; e.goal = 'lure'; if (!(field.dist[e.c] < Infinity) && !(e.n >= 0 && field.dist[e.n] < Infinity)) { e.lured = null; field = this.field; e.goal = null; } }
    else if (e.type === 'flood' && !e.blockedBy) {
      let best = null, bd = d.siege + 1e-6;
      for (const n of this.nodes) if (n.siege) { const v = n.siege.dist[pc]; if (v <= bd && !(e.siege && e.siege !== n && e.siege.siege && e.siege.siege.dist[pc] <= d.siege)) { bd = v; best = n; } }
      if (best !== e.siege) { e.siege = best; e.combo = 0; if (best) this.emit('siege', { enemy: e, node: best }); }
      if (best) { field = best.siege; e.goal = 'siege'; }
    } else e.siege = null;
    if (e.field !== field || e.fv !== this.version) { const had = e.field; e.field = field; e.fv = this.version; this.reorient(e, field, had); }
    // 阻挡
    if (!e.blockedBy && !e.boss) {
      const t0 = this.towerAt.get(e.c);
      if (t0 && t0.onLink && e.t < 0.12 && !(e.n < 0 && e.t === 0 && false)) this.tryBlock(e, t0);
      if (!e.blockedBy) for (const j of this.g.nb[pc]) { const t = this.towerAt.get(j); if (t && t.node && t.type === 'firewall' && (e.n < 0 || e.t < 0.25 || e.t > 0.75)) { if (this.tryBlock(e, t)) break; } }
    }
    let speed = e.speed * (1 - e.slow) * (legacy && e.slow < RULES.legacySpeed ? RULES.legacySpeed / Math.max(0.001, 1 - e.slow) : 1);
    let move = !e.blockedBy, wantRange = d.ranged && e.lured;
    if (wantRange && Math.hypot(e.lured.x - e.x, e.lured.z - e.z) <= 1.9) move = false;
    if (e.castT > 0) { e.castT -= dt; move = false; }
    e.atSiege = false;
    if (move) { const r = this.advance(e, speed * dt, field); if (e.dead) return; if (r === 'goal') { if (e.goal === 'siege') { e.atSiege = true; move = false; } else if (e.goal === 'lure') move = false; } }
    e.moving = move && !e.blockedBy;
    this.placeEnemy(e, dt);
    this.enemyAttack(e, d, dt);
    if (d.shieldEvery && !e.dead) {
      e.timers.sh = (e.timers.sh ?? 1.5) - dt;
      if (e.timers.sh <= 0) {
        const list = this.enemies.filter(o => !o.dead && !o.boss && o.shield <= 0 && Math.hypot(o.x - e.x, o.z - e.z) <= d.shieldR);
        if (list.length) { const v = d.shield * (0.6 + 0.4 * this.scale()); for (const o of list) { o.shield = o.shieldMax = v; } this.emit('pack', { enemy: e, ids: list.map(o => o.id) }); e.timers.sh = d.shieldEvery; } else e.timers.sh = 0.5;
      }
    }
  }
  reorient(e, f, had) {
    if (e.n < 0) return;
    const bl = f.blocked; let fwd = f.dist[e.n] + (1 - e.t), back = f.dist[e.c] + e.t;
    if (bl.has(e.n) && e.t <= 0.55) fwd = Infinity;
    if (bl.has(e.c) && e.t < 0.45) back = back + 0.5;
    if (back < fwd - 1e-6) { const c = e.c; e.c = e.n; e.n = c; e.t = 1 - e.t; if (had && !e.blockedBy) this.emit('uturn', { enemy: e }); }
  }
  advance(e, dist, f) {
    let guard = 0;
    while (dist > 1e-7 && guard++ < 8) {
      if (e.n < 0) {
        const nx = f.next[e.c];
        if (nx < 0) { if (f === this.field) { const c = this.g.cells[e.c]; if (c.t === 'O') this.leak(e, c.key); } return 'goal'; }
        e.n = nx; e.t = 0;
      }
      let lim = 1; const t = this.towerAt.get(e.n), blk = t && t.onLink && !e.boss && e.skip !== t.id;
      if (blk && e.t < 0.46) { lim = 0.46; }
      const m = Math.min(dist, lim - e.t); e.t += m; dist -= m; e.dist += m;
      if (blk && e.t >= 0.46 - 1e-6 && e.t < 0.5) { if (this.tryBlock(e, t)) return 'blocked'; }
      if (e.t >= 1 - 1e-6) { e.c = e.n; e.n = -1; e.t = 0; this.enterCell(e); if (e.dead) return 'dead'; }
    }
    return 'ok';
  }
  enterCell(e) {
    const n = this.nodeAt.get(e.c);
    if (n && !n.by) {
      this.emit('nodePass', { node: n, enemy: e });
      if (e.type === 'worm' && !e.copied) {
        e.copied = true; const c = this.spawn('worm', e.gate, { copy: true, at: e, lane: e.lane > 0 ? e.lane - 0.3 : e.lane + 0.3 });
        c.hp = Math.max(1, Math.round(e.hp)); c.maxHp = e.maxHp; c.trap = 0.3; c.split = 0.6; this.emit('copy', { from: e, to: c, node: n });
      }
    }
  }
  placeEnemy(e, dt) {
    const a = this.g.cells[e.c], b = e.n >= 0 ? this.g.cells[e.n] : null; let x = a.x, z = a.y;
    let hx = e.hx ?? 0, hz = e.hz ?? 1;
    if (b) { hx = b.x - a.x; hz = b.y - a.y; let t = e.t; if (e.stagger > 0) { e.stagger -= dt; } x += hx * t; z += hz * t; }
    e.hx = hx; e.hz = hz;
    let lane = e.lane; const tw = this.towerAt.get(this.physCell(e));
    if (tw && tw.onLink && !e.boss && !e.blockedBy) lane = (e.lane >= 0 ? 1 : -1) * 0.34;
    let back = 0;
    if (e.blockedBy && e.slot != null) { const s = e.slot; lane = [-0.24, 0.24, 0, -0.3, 0.3, -0.12, 0.12, 0.2, -0.2][s % 9]; back = s >= 3 ? 0.3 : (s === 2 ? 0.12 : 0); if (ENEMIES[e.type].weight >= 3) lane *= 0.4; }
    if (e.boss) lane = 0;
    if (e.atSiege) { const n = e.siege; if (n) { hx = n.x - a.x; hz = n.y - a.y; const lunge = e.wind > 0 ? 0.0 : 0.12; back = -(0.1 + lunge); } }
    const tx = -hz * lane - hx * back, tz = hx * lane - hz * back, k = Math.min(1, dt * 5);
    e.ox += (tx - e.ox) * k; e.oz += (tz - e.oz) * k; e.x = x + e.ox; e.z = z + e.oz;
    let face = e.face;
    if (e.blockedBy) face = Math.atan2(e.blockedBy.x - e.x, e.blockedBy.z - e.z); else if (e.atSiege && e.siege) face = Math.atan2(e.siege.x - e.x, e.siege.y - e.z); else if (e.goal === 'lure' && !e.moving && e.lured) face = Math.atan2(e.lured.x - e.x, e.lured.z - e.z); else if (e.moving) face = Math.atan2(hx, hz);
    e.face += angDiff(face, e.face) * Math.min(1, dt * 8);
  }
  enemyAttack(e, d, dt) {
    const rate = m => m * (1 + e.weak);
    if (e.cd > 0) e.cd -= dt;
    if (e.wind > 0) {                                  // 前摇结束后结算
      e.wind -= dt; if (e.wind > 0) return; const tg = e.windT; e.windT = null; if (!tg) return;
      if (tg.kind === 'node') { const n = tg.node, v = d.melee * Math.min(d.rampMax || 1, 1 + (d.ramp || 0) * (e.combo || 0)); e.combo = (e.combo || 0) + 1; if (n.by === 'tower') this.hitTower(n.tower, v, e, 'impact'); else if (n.by === 'isolator') this.hitIso(n, v, e); }
      else if (tg.kind === 'tower' && !tg.t.dead) this.hitTower(tg.t, d.melee, e, e.type === 'flood' ? 'impact' : 'melee');
      return;
    }
    if (e.cd > 0) return;
    if (d.ranged) {
      const tg = this.rangedTarget(e, d); if (!tg) return;
      e.cd = rate(d.rate); e.atkAt = this.time; e.atkTo = { x: tg.x, z: tg.z ?? tg.y };
      this.shots.push({ kind: 'ransom', from: e.id, x: e.x, z: e.z, sx: e.x, sz: e.z, tower: tg.iso ? null : tg.t, node: tg.iso ? tg.node : null, t: 0, dur: Math.max(0.25, Math.hypot(tg.x - e.x, (tg.z) - e.z) / 6.5), dmg: d.ranged, enc: d.encrypt, id: this.nid++, tx: tg.x, tz: tg.z });
      this.emit('eshot', { enemy: e, shot: this.shots[this.shots.length - 1] }); return;
    }
    if (!d.melee) return;
    let tg = null;
    if (e.blockedBy) tg = { kind: 'tower', t: e.blockedBy };
    else if (e.atSiege && e.siege && (e.siege.by === 'tower' || e.siege.by === 'isolator')) tg = { kind: 'node', node: e.siege };
    else if (e.goal === 'lure' && !e.moving && e.lured) tg = { kind: 'tower', t: e.lured };
    else if (e.boss) { const t = this.towers.filter(t => t.onLink && Math.hypot(t.x - e.x, t.z - e.z) < 1.3)[0]; if (t) tg = { kind: 'tower', t }; }
    if (!tg) return;
    const wind = e.type === 'flood' || e.boss ? 0.55 : 0.22; e.wind = wind; e.windT = tg; e.cd = rate(d.rate); e.atkAt = this.time;
    this.emit('swing', { enemy: e, target: tg, wind });
  }
  rangedTarget(e, d) {
    const inR = t => Math.hypot(t.x - e.x, t.z - e.z) <= d.range; let best = null, bd = 1e9;
    for (const t of this.towers) if (t.type === 'honeypot' && inR(t)) { const v = Math.hypot(t.x - e.x, t.z - e.z); if (v < bd) { bd = v; best = t; } }
    if (!best && e.blockedBy) best = e.blockedBy;
    if (!best) for (const t of this.towers) if (inR(t)) { const v = Math.hypot(t.x - e.x, t.z - e.z); if (v < bd) { bd = v; best = t; } }
    if (best) return { t: best, x: best.x, z: best.z };
    for (const n of this.nodes) if (n.by === 'isolator' && Math.hypot(n.x - e.x, n.y - e.z) <= d.range) return { iso: true, node: n, x: n.x, z: n.y };
    return null;
  }
  leak(e, key) {
    if (e.dead) return; const d = ENEMIES[e.type]; e.dead = true; this.integrity = Math.max(0, this.integrity - d.leak); this.stats.leaks++; this.stats.leakBy[e.type] = (this.stats.leakBy[e.type] || 0) + 1;
    this.emit('leak', { enemy: e, exit: key, dmg: d.leak }); { const l = this.log[this.log.length - 1], k = e.type + key; if (l?.lk === k && this.time - l.time < 5) { l.n++; l.dm += d.leak; l.time = this.time; l.text = `${l.n} 个${d.name}进入${this.map.exits[key].name}，中枢完整度 −${l.dm}`; } else { this.note('leak', `${d.name}进入${this.map.exits[key].name}，中枢完整度 −${d.leak}`); Object.assign(this.log[this.log.length - 1], { lk: k, n: 1, dm: d.leak }); } }
    if (this.integrity <= 0 && this.phase !== 'lost' && !this.opt.immortal) { this.phase = 'lost'; this.emit('end', { win: false }); this.note('leak', '中枢完整度归零，连接中断'); }
  }

  // ---------- 首领 ----------
  updateBoss(e, d, dt) {
    this.stats.bossTime += dt; const r = e.hp / e.maxHp, T = e.timers;
    const ph = e.type === 'puppet' ? (r > 0.7 ? 0 : r > 0.35 ? 1 : 2) : e.type === 'mirage' ? (r > 0.55 ? 0 : 1) : (r > 0.72 ? 0 : r > 0.38 ? 1 : 2);
    if (ph > e.phase) {
      e.phase = ph; e.castT = 1.6; e.phaseAt = this.time; this.emit('phase', { enemy: e, phase: ph, name: d.phases[ph] }); this.note('boss', `${d.name}进入“${d.phases[ph]}”阶段`);
      if (e.type === 'puppet') for (let i = 0; i < 7; i++) { const w = this.spawn('worm', e.gate, { at: e, hpMul: 0.8, lane: (i % 3 - 1) * 0.28 }); w.trap = 0.05 + 0.15 * i; w.fromBoss = e.id; this.emit('brood', { enemy: e, child: w }); }
      if (e.type === 'umbra') { T.brood = 2; T.lock = 1.8; e.revealed = 0; }
    }
    if (e.type === 'puppet') {
      T.surge -= dt; if (T.surge <= 0) {
        let tg = null, bd = d.surgeR; for (const n of this.nodes) if (n.by === 'tower' || n.by === 'isolator') { const v = Math.hypot(n.x - e.x, n.y - e.z); if (v < bd) { bd = v; tg = { node: n, x: n.x, z: n.y, tower: n.tower }; } }
        if (!tg) { bd = 4.5; for (const t of this.towers) if (t.onLink) { const v = Math.hypot(t.x - e.x, t.z - e.z); if (v < bd) { bd = v; tg = { x: t.x, z: t.z, tower: t }; } } }
        if (tg) { T.surge = d.surge; e.castT = 1.2; const w = { kind: 'surge', t: d.surgeWarn, max: d.surgeWarn, x: tg.x, z: tg.z, node: tg.node || null, tower: tg.tower || null, boss: e }; this.warns.push(w); this.emit('warn', { warn: w, enemy: e }); this.note('boss', `洪峰锁定${tg.node ? tg.node.name : '前方阻挡塔'}，${d.surgeWarn} 秒后抵达`); e.surgeW = w; }
        else T.surge = 0.6;
      }
      if (e.surgeW && e.surgeW.t <= dt) {
        const w = e.surgeW; e.surgeW = null; this.emit('surge', { enemy: e, warn: w });
        if (w.node) { if (w.node.by === 'isolator') { w.node.iso.hp = 0; this.emit('isoDead', { node: w.node }); this.openNode(w.node, 'isoDead'); } else if (w.node.by === 'tower') this.hitTower(w.node.tower, d.surgeDmg, e, 'surge'); }
        else if (w.tower && !w.tower.dead) this.hitTower(w.tower, d.surgeDmg * 0.6, e, 'surge');
      }
    }
    if (e.type === 'mirage') {
      T.hole -= dt; if (T.hole <= 0) { if (this.castHole(e, 'hole', d.holeWarn, d.holeTime, 2)) T.hole = d.hole; else T.hole = 1; }
      if (e.phase >= 1) { T.storm -= dt; if (T.storm <= 0 && this.towers.some(t => Math.hypot(t.x - e.x, t.z - e.z) <= d.stormR)) { T.storm = d.storm; const w = { kind: 'storm', t: 1.1, max: 1.1, x: e.x, z: e.z, r: d.stormR, boss: e }; this.warns.push(w); e.stormW = w; e.castT = 1.2; this.emit('warn', { warn: w, enemy: e }); } }
      if (e.stormW) { e.stormW.x = e.x; e.stormW.z = e.z; if (e.stormW.t <= dt) { e.stormW = null; const ids = []; for (const t of this.towers) if (Math.hypot(t.x - e.x, t.z - e.z) <= d.stormR) { if (t.shield > 0) this.emit('shieldBreak', { tower: t }); t.shield = 0; t.shieldT = 0; t.storm = d.stormTime; ids.push(t.id); this.hitTower(t, 45, e, 'storm'); } this.emit('storm', { enemy: e, ids }); this.note('boss', `路由风暴波及 ${ids.length} 座塔`); } }
    }
    if (e.type === 'umbra') {
      if (e.phase === 1) { T.brood -= dt; if (T.brood <= 0) { T.brood = d.brood; for (let i = 0; i < 2; i++) { const w = this.spawn('trojan', e.gate, { at: e, lane: i ? 0.24 : -0.24, hpMul: 0.8 }); w.trap = 0.05 + i * 0.5; w.fromBoss = e.id; this.emit('brood', { enemy: e, child: w }); } } }
      if (e.phase === 2) { T.lock -= dt; if (T.lock <= 0) { if (this.castHole(e, 'lock', d.lockWarn, d.lockTime, 3)) T.lock = d.lock; else T.lock = 1; } }
    }
    for (const w of this.warns) if ((w.kind === 'hole' || w.kind === 'lock') && w.boss === e && w.t <= dt && !w.fired) { w.fired = true; this.openHole(w); }
  }
  ringCells() { if (this._ring) return this._ring; const s = new Set(); for (const c of this.g.cells) if (c.pass && c.t === '#' && !c.legacy && ((c.y === 3 && c.x >= 5 && c.x <= 17) || (c.y === 11 && c.x >= 5 && c.x <= 17) || (c.x === 5 && c.y >= 3 && c.y <= 11) || (c.x === 17 && c.y >= 3 && c.y <= 11))) s.add(c.i); return (this._ring = s); }
  // 选择一段不会封死任何入口与敌人的链路。优先首领前方、影响入口多的位置
  pickHole(e, kind, len) {
    const ok = i => { const c = this.g.cells[i]; return c.t === '#' && !this.towerAt.has(i) && !this.blocked.has(i) && (kind !== 'lock' || this.ringCells().has(i)); };
    const here = this.physCell(e), own = tracePath(this.g, this.field, here) || [], cand = [];
    const scan = (path, own_) => { for (let i = own_ ? 2 : 1; i + len <= path.length; i++) { const run = path.slice(i, i + len); if (run.every(ok)) cand.push({ cells: run, ahead: own_ ? i : 99 }); } };
    scan(own, true); for (const k in this.routes) if (this.routes[k].path) scan(this.routes[k].path, false);
    let best = null, bs = -1; const seen = new Set();
    for (const c of cand) {
      const key = c.cells.slice().sort((a, b) => a - b).join(); if (seen.has(key)) continue; seen.add(key);
      const p = this.preview({ block: c.cells }); if (!p.ok) continue;
      const n = Object.values(p.routes).filter(r => r.changed).length; if (!n) continue;
      const s = n * 3 + (c.ahead < 12 ? 4 - Math.abs(c.ahead - 5) * 0.25 : 0); if (s > bs + 1e-9) { bs = s; best = c.cells; }
    }
    return best;
  }
  castHole(e, kind, warn, time, len, cells) {
    const run = cells || this.pickHole(e, kind, len); if (!run) return false;
    const w = { kind, t: warn, max: warn, cells: run, time, len, boss: e, x: this.g.cells[run[run.length >> 1]].x, z: this.g.cells[run[run.length >> 1]].y };
    this.warns.push(w); if (e) e.castT = 1.1; this.emit('warn', { warn: w, enemy: e }); this.note('boss', kind === 'lock' ? `蛰影正在锁定运维环，${warn} 秒后生效` : `检测到伪路由通告，${warn} 秒后形成黑洞`); return true;
  }
  openHole(w) {
    let cells = w.cells; const bad = cells.some(c => this.towerAt.has(c) || this.blocked.has(c)) || !this.preview({ block: cells }).ok;
    if (bad) { const alt = this.pickHole(w.boss, w.kind, w.len); if (!alt) { this.emit('holeFail', { warn: w }); return; } cells = alt; }
    const h = { id: this.nid++, kind: w.kind, cells, t: w.time, max: w.time }; this.holes.push(h);
    this.emit('hole', { hole: h, enemy: w.boss }); this.note('boss', w.kind === 'lock' ? '运维环一段被锁死' : '路由黑洞形成，路径被截断'); this.recompute(w.kind, { cells });
  }

  // ---------- 伤害 ----------
  hitTower(t, dmg, e, kind) {
    if (!t || t.dead) return; let left = dmg, abs = 0; this.stats.taken += dmg;
    if (t.shield > 0) { abs = Math.min(t.shield, left); t.shield -= abs; left -= abs; if (t.shield <= 0) { t.shield = 0; t.shieldT = 0; this.emit('shieldBreak', { tower: t }); } }
    t.hp -= left; t.lastHit = this.time; this.emit('towerHit', { tower: t, enemy: e, kind, dmg: left, abs });
    if (e && t.st.thorn && kind !== 'payload' && !e.dead) { this.damage(e, t.st.thorn, t, 'thorn'); e.slow = Math.max(e.slow, 1 - t.st.thornSlow); e.slowT = 2; }
    if (t.hp <= 0) {
      t.hp = 0; this.stats.lost++; this.emit('towerDead', { tower: t, enemy: e, kind }); this.note('loss', `${TOWERS[t.type].name}被${e ? ENEMIES[e.type].name : '攻击'}摧毁`); this.dropTower(t, 'dead');
    }
  }
  hitIso(n, dmg, e) { n.iso.hp -= dmg; n.iso.lastHit = this.time; this.emit('isoHit', { node: n, enemy: e, dmg }); if (n.iso.hp <= 0) { this.emit('isoDead', { node: n }); this.openNode(n, 'isoDead'); } }
  damage(e, dmg, src, kind) {
    if (e.dead) return; const d = ENEMIES[e.type]; let v = dmg * (1 + e.vuln); if (d.armor && e.phase === 1) v *= 1 - d.armor;
    let left = v;
    if (e.shield > 0) { const mul = src?.st?.shieldMul || 1, a = Math.min(e.shield, left * mul); e.shield -= a; left -= a / mul; if (e.shield <= 0.01) { e.shield = 0; this.emit('eShieldBreak', { enemy: e }); } }
    e.hp -= left; e.lastHit = this.time; if (src) { src.dmg = (src.dmg || 0) + v; this.stats.damage[src.type] = (this.stats.damage[src.type] || 0) + v; }
    this.emit('hit', { enemy: e, dmg: left, abs: v - left, kind, src });
    if (e.hp <= 0) this.kill(e, src, kind);
  }
  kill(e, src, kind) {
    if (e.dead) return; e.dead = true; e.hp = 0; const d = ENEMIES[e.type]; const b = e.copy ? Math.ceil(d.bounty / 2) : d.bounty;
    this.stats.kills[e.type] = (this.stats.kills[e.type] || 0) + 1; this.stats.killTotal++; if (src) src.kills++;
    this.gain(b); if (d.intel) this.gainIntel(d.intel, 'kill', { x: e.x, y: e.z });
    this.emit('kill', { enemy: e, src, kind, bounty: b, payload: e.disguised });
    if (d.payload && e.disguised) { for (const t of this.towers.slice()) if (Math.hypot(t.x - e.x, t.z - e.z) <= d.payloadR) this.hitTower(t, d.payload, e, 'payload'); this.note('loss', '未显形的木马被击碎，载荷波及附近设备'); }
    if (e.boss) { this.note('boss', `${d.name}被清除`); for (const h of this.holes) h.t = Math.min(h.t, 0.5); this.warns = this.warns.filter(w => w.boss !== e); }
  }

  // ---------- 塔 ----------
  inSector(t, e) { const dx = e.x - t.x, dz = e.z - t.z, r = Math.hypot(dx, dz); if (r > t.st.range + 0.15) return false; return Math.abs(angDiff(Math.atan2(dx, dz), t.dir)) <= t.st.arc * Math.PI / 360 + 0.02; }
  updateTower(t, dt) {
    const s = t.st; if (t.skillCd > 0) t.skillCd = Math.max(0, t.skillCd - dt);
    if (t.shieldT > 0) { t.shieldT -= dt; if (t.shieldT <= 0) { t.shield = 0; this.emit('shieldEnd', { tower: t }); } }
    if (t.storm > 0) t.storm -= dt; if (t.encImm > 0) t.encImm -= dt;
    if (t.enc > 0) { t.enc -= dt; if (t.enc <= 0) { t.enc = 0; this.emit('decrypt', { tower: t, auto: true }); } }
    if (s.regen && this.time - t.lastHit > s.regenDelay && t.hp < t.maxHp) { t.hp = Math.min(t.maxHp, t.hp + s.regen * dt); t.regen = true; } else t.regen = false;
    if (t.enc > 0) { t.heal = []; t.target = null; t.charge = 0; return; }
    const sp = t.storm > 0 ? 0.6 : 1; if (t.cd > 0) t.cd -= dt * sp;
    if (t.type === 'firewall') {
      if (t.cd <= 0) {
        const list = t.held.filter(e => !e.dead && e.blockedBy === t); if (!list.length) { t.target = null; return; }
        t.cd = s.rate; t.atkAt = this.time; const tg = s.sweep ? list : [list.sort((a, b) => this.remain(a) - this.remain(b))[0]]; t.target = tg[0].id; this.emit('bash', { tower: t, ids: tg.map(e => e.id), sweep: s.sweep });
        for (const e of tg) this.damage(e, s.dmg, t, 'bash');
      }
    } else if (t.type === 'interceptor') this.interceptor(t, s, dt, sp);
    else if (t.type === 'sandbox') {
      for (const e of this.enemies) if (!e.dead && this.canScan(e) && Math.hypot(e.x - t.x, e.z - t.z) <= s.detect) {
        if (!this.hidden(e)) { if (ENEMIES[e.type].stealth) e.revealed = RULES.revealHold; continue; }
        e.scan += dt / s.scan; e.scanTouch = true; if (e.scan >= 1) { e.scan = 0; this.reveal(e, 'scan'); this.emit('scanned', { enemy: e, tower: t }); }
      }
      if (t.cd <= 0) {
        const tg = this.pick(t, e => !e.fly && !this.hidden(e) && Math.hypot(e.x - t.x, e.z - t.z) <= s.range); if (!tg) { t.target = null; return; }
        t.cd = s.rate; t.atkAt = this.time; t.aim = Math.atan2(tg.x - t.x, tg.z - t.z); t.target = tg.id;
        this.shots.push({ id: this.nid++, kind: 'pod', tower: t, src: t, enemy: tg, t: 0, dur: 0.6, sx: t.x, sz: t.z, tx: tg.x, tz: tg.z, st: s }); this.emit('shot', { tower: t, shot: this.shots[this.shots.length - 1] });
      }
    } else if (t.type === 'repair') {
      const list = this.towers.filter(o => o !== t && o.hp < o.maxHp - 0.01 && Math.hypot(o.x - t.x, o.z - t.z) <= s.range + 0.01).sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp).slice(0, s.targets);
      t.heal = list.map(o => o.id); for (const o of list) { const v = Math.min(o.maxHp - o.hp, s.heal * dt * sp); o.hp += v; t.healed += v; this.stats.healed += v; o.healedAt = this.time; }
    }
  }
  canScan(e) { const d = ENEMIES[e.type]; return !e.fly && (e.disguised || (d.stealth && e.phase === 0)); }
  pick(t, f, pref) { let best = null, bv = Infinity; for (const e of this.enemies) { if (e.dead || !f(e)) continue; let v = this.remain(e); if (pref && !pref(e)) v += 1000; if (v < bv) { bv = v; best = e; } } return best; }
  interceptor(t, s, dt, sp) {
    const valid = e => !this.hidden(e) && this.inSector(t, e);
    if (s.pierce && t.charge > 0) {
      const e = t.chargeE; if (e && !e.dead && this.inSector(t, e)) { t.aim = Math.atan2(e.x - t.x, e.z - t.z); }
      t.charge -= dt * sp; if (t.charge > 0) return;
      const dx = Math.sin(t.aim), dz = Math.cos(t.aim); const hit = [];
      for (const o of this.enemies) { if (o.dead) continue; const rx = o.x - t.x, rz = o.z - t.z, al = rx * dx + rz * dz; if (al < 0 || al > s.range + 0.2) continue; if (Math.abs(rx * dz - rz * dx) <= s.width + (o.boss ? 0.35 : 0.08)) hit.push(o); }
      t.atkAt = this.time; this.emit('rail', { tower: t, x: t.x, z: t.z, dx, dz, len: s.range, ids: hit.map(o => o.id) }); for (const o of hit) this.damage(o, s.dmg, t, 'rail'); return;
    }
    if (t.cd > 0) { const c = this.enemies.find(e => e.id === t.target); if (c && !c.dead && valid(c)) t.aim = Math.atan2(c.x - t.x, c.z - t.z); return; }
    const tg = this.pick(t, valid, s.slow ? (e => e.slowT <= 0.35) : null); if (!tg) { t.target = null; return; }
    t.target = tg.id; t.aim = Math.atan2(tg.x - t.x, tg.z - t.z); t.cd = s.rate;
    if (s.pierce) { t.charge = 0.45; t.chargeE = tg; this.emit('charge', { tower: t, enemy: tg }); return; }
    t.atkAt = this.time; const dist = Math.hypot(tg.x - t.x, tg.z - t.z);
    this.shots.push({ id: this.nid++, kind: s.slow ? 'tracer' : 'bolt', tower: t, src: t, enemy: tg, t: 0, dur: Math.max(0.05, dist / (s.slow ? 22 : 13)), sx: t.x, sz: t.z, tx: tg.x, tz: tg.z, st: s }); this.emit('shot', { tower: t, shot: this.shots[this.shots.length - 1] });
  }
  updateShots(dt) {
    for (const s of this.shots) {
      s.t += dt; if (s.enemy && !s.enemy.dead) { s.tx = s.enemy.x; s.tz = s.enemy.z; } if (s.tower && s.kind === 'ransom') { s.tx = s.tower.x; s.tz = s.tower.z; }
      if (s.t < s.dur) continue; s.done = true;
      if (s.kind === 'ransom') {
        const e = this.enemies.find(o => o.id === s.from) || { type: 'ransom', id: s.from, x: s.sx, z: s.sz, dead: true };
        if (s.node) { if (s.node.by === 'isolator') this.hitIso(s.node, s.dmg, e); }
        else if (!s.tower.dead) { const t = s.tower; const sh = t.shield > 0; this.hitTower(t, s.dmg, e, 'ransom'); if (!t.dead && t.type !== 'honeypot' && t.encImm <= 0 && !sh) { if (t.enc <= 0) this.emit('encrypt', { tower: t, enemy: e }); t.enc = Math.max(t.enc, s.enc); t.encMax = s.enc; } }
        this.emit('shotEnd', { shot: s });
      } else if (s.kind === 'pod') {
        const st = s.st; this.emit('blast', { x: s.tx, z: s.tz, r: st.splash, tower: s.tower, zone: !!st.zone });
        for (const e of this.enemies.slice()) if (!e.dead && !e.fly && Math.hypot(e.x - s.tx, e.z - s.tz) <= st.splash + (e.boss ? 0.3 : 0)) this.damage(e, st.dmg, s.src, 'blast');
        if (st.zone) this.zones.push({ id: this.nid++, x: s.tx, z: s.tz, r: st.splash, t: st.zone, max: st.zone, dps: st.zoneDps, src: s.src, tick: 0 });
      } else {
        const e = s.enemy; if (e && !e.dead) { if (s.st.slow) { e.slow = Math.max(e.slow, 1 - s.st.slow); e.slowT = s.st.slowTime; e.weak = s.st.weaken; e.weakT = s.st.slowTime; } this.damage(e, s.st.dmg, s.src, s.kind); } this.emit('shotEnd', { shot: s });
      }
    }
    if (this.shots.some(s => s.done)) this.shots = this.shots.filter(s => !s.done);
  }
  updateZones(dt) {
    for (const z of this.zones) { z.t -= dt; z.tick -= dt; if (z.tick <= 0) { z.tick = 0.5; for (const e of this.enemies.slice()) if (!e.dead && !e.fly && Math.hypot(e.x - z.x, e.z - z.z) <= z.r) this.damage(e, z.dps * 0.5, z.src, 'zone'); } }
    if (this.zones.some(z => z.t <= 0)) this.zones = this.zones.filter(z => z.t > 0);
  }
}
