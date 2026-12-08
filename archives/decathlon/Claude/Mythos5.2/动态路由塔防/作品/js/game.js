// 对局模拟：确定性固定步长
import { T, PASSABLE, MAP_DEFS, buildMap, computeField, nextCell, routeFrom, DIRS } from './maps.js';
import { TOWERS, ENEMIES, BOSSES, ITEMS, makeWaves, rngOf } from './data.js';

export const DT = 1 / 30;
const REISO = 6; // 再次隔离间隔
const d2 = (ax, ay, bx, by) => (ax - bx) * (ax - bx) + (ay - by) * (ay - by);

export class Game {
  constructor(mi) {
    this.mi = mi; this.def = MAP_DEFS[mi]; this.map = buildMap(this.def); this.waves = makeWaves(mi);
    this.rng = rngOf(77 + mi); this.t = 0; this.nextId = 1;
    this.compute = [260, 230, 270][mi]; this.intel = 4; this.integrity = 100; this.wave = -1; this.waveActive = false; this.countdown = 15;
    this.spawns = []; this.towers = []; this.enemies = []; this.shots = []; this.events = []; this.zones = [];
    this.nodes = this.map.nodes.map(n => ({ ...n, cell: this.map.idx(n.x, n.y), struct: null, iso: null, reiso: 0, hold: 0 }));
    this.holes = []; // {cells:[], t, warn, kind}
    this.downgrades = []; // {cells:Set, t}
    this.itemCd = { isolator: 0, downgrade: 0, restore: 0 };
    this.stats = { kills: 0, leaks: 0, built: 0, lost: 0, reroutes: 0, dmgTaken: 0, intelGot: 0, computeGot: 0, isoHeld: 0, items: 0, skills: 0, maxCombo: 0 };
    this.over = null; this.intelFrac = 0;
    this.recompute(true);
  }
  ev(type, o = {}) { this.events.push({ type, t: this.t, ...o }); }
  cellXY(i) { return [i % this.map.w, (i / this.map.w) | 0]; }
  cellType(x, y) { if (x < 0 || y < 0 || x >= this.map.w || y >= this.map.h) return T.VOID; return this.map.cells[this.map.idx(x, y)]; }
  // ---- 通行 ----
  blockedSet(extra, remove) {
    const s = new Set();
    for (const n of this.nodes) if ((n.struct || n.iso) && !(remove && remove.has(n.cell))) s.add(n.cell);
    for (const h of this.holes) if (h.active) for (const c of h.cells) s.add(c);
    if (extra) for (const c of extra) s.add(c);
    return s;
  }
  oldSet(extra) { const s = new Set(); for (const d of this.downgrades) for (const c of d.cells) s.add(c); if (extra) for (const c of extra) s.add(c); return s; }
  routesFor(field, blocked) {
    return this.map.entries.map(e => { const i = this.map.idx(e.x, e.y); const r = routeFrom(this.map, field, i, blocked); return { key: e.key, cells: r || [], exit: r ? this.map.exits[field.exitOf[i]].key : null }; });
  }
  // 检查一个通行变化是否会封死入口或场上地面敌人
  check(blocked, old) {
    const f = computeField(this.map, blocked, old || this.oldSet()); const cut = [];
    for (const e of this.map.entries) { const i = this.map.idx(e.x, e.y); if (!isFinite(f.dist[i])) cut.push(i); }
    for (const e of this.enemies) {
      if (e.flying || !e.alive) continue;
      const okA = isFinite(f.dist[e.cell]) || this.anyNbFinite(f, e.cell, blocked);
      const okB = e.next >= 0 && !blocked.has(e.next) && isFinite(f.dist[e.next]);
      if (!okA && !okB) cut.push(e.cell);
    }
    return { ok: cut.length === 0, cut, field: f };
  }
  anyNbFinite(f, i, blocked) { const [x, y] = this.cellXY(i); for (const [dx, dy] of DIRS) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= this.map.w || yy >= this.map.h) continue; const j = yy * this.map.w + xx; if (!blocked.has(j) && isFinite(f.dist[j])) return true; } return false; }
  preview(blocked, old) {
    const r = this.check(blocked, old);
    const routes = this.routesFor(r.field, blocked);
    const changed = routes.map((rt, k) => rt.cells.join() !== (this.routes[k] ? this.routes[k].cells.join() : ''));
    return { ...r, routes, changed };
  }
  recompute(initial) {
    this.blocked = this.blockedSet(); this.old = this.oldSet();
    this.field = computeField(this.map, this.blocked, this.old);
    const prev = this.routes; this.routes = this.routesFor(this.field, this.blocked);
    if (!initial && prev) {
      const changed = this.routes.map((r, k) => r.cells.join() !== prev[k].cells.join());
      if (changed.some(x => x)) { this.stats.reroutes++; this.ev('reroute', { changed, prev }); }
      this.routeChangeT = this.t; this.prevRoutes = prev; this.changedRoutes = changed;
    }
    for (const e of this.enemies) if (!e.flying && e.alive) this.resteer(e);
  }
  resteer(e) {
    if (e.detour && e.detour.some(c => this.blocked.has(c))) e.detour = null;
    if (e.next < 0) return;
    if (this.blocked.has(e.next) && !this.blocked.has(e.cell)) { const c = e.cell; e.cell = e.next; e.next = c; e.prog = 1 - e.prog; return; }
    if (e.detour && e.detour.length) return;
    const f = this.field.dist; const fwd = (1 - e.prog) + f[e.next], back = e.prog + f[e.cell];
    if (isFinite(back) && back + 0.5 < fwd) { const c = e.cell; e.cell = e.next; e.next = c; e.prog = 1 - e.prog; e.turned = this.t; }
  }
  // ---- 部署 ----
  canPlace(type, x, y) {
    const def = TOWERS[type], ct = this.cellType(x, y), i = this.map.idx(x, y);
    if (this.towers.some(t => t.cell === i)) return { ok: false, why: '该位置已有设备' };
    let kind = ct === T.LINK || ct === T.OLD ? 'link' : ct === T.NODE ? 'node' : ct === T.PLAT ? 'plat' : null;
    if (!kind || !def.place.includes(kind)) return { ok: false, why: kind ? `${def.name}不能部署在${{ link: '链路', node: '交换节点', plat: '设备平台' }[kind]}上` : '这里不能部署' };
    if (this.compute < def.cost) return { ok: false, why: '算力不足' };
    if (kind === 'node') {
      const n = this.nodes.find(n => n.cell === i);
      if (n.iso) return { ok: false, why: '节点已被隔离器隔离' };
      if (n.reiso > 0) return { ok: false, why: `节点刚恢复直通，${n.reiso.toFixed(1)} 秒后才能再次隔离` };
      if (this.intel < (def.nodeIntel || 0)) return { ok: false, why: '情报不足（隔离节点需要 1 情报）' };
      if (this.enemies.some(e => e.alive && !e.flying && d2(e.x, e.y, x, y) < 0.5)) return { ok: false, why: '节点上有敌人经过，无法隔离' };
      const r = this.preview(this.blockedSet([i]));
      if (!r.ok) return { ok: false, why: '会封死道路：有入口或敌人将无路可走', cut: r.cut, pv: r };
      return { ok: true, node: n, pv: r };
    }
    if (kind === 'link') {
      if (this.blocked.has(i)) return { ok: false, why: '这里正被路由黑洞/锁死' };
      if (this.enemies.some(e => e.alive && !e.flying && d2(e.x, e.y, x, y) < 0.36)) return { ok: false, why: '敌人正在这一格上' };
    }
    return { ok: true };
  }
  place(type, x, y, facing = 0) {
    const c = this.canPlace(type, x, y); if (!c.ok) { this.ev('deny', { why: c.why, cut: c.cut, x, y }); return c; }
    const def = TOWERS[type], i = this.map.idx(x, y);
    const t = { id: this.nextId++, type, x, y, cell: i, level: 1, branch: null, hp: def.hp, maxHp: def.hp, shield: 0, shieldT: 0, enc: 0, cd: 0.5, skillCd: 0, facing, onNode: !!c.node, blockers: [], spent: def.cost, born: this.t, aim: facing * Math.PI / 2, beamT: 0, hitT: 0 };
    this.compute -= def.cost;
    if (c.node) { this.intel -= def.nodeIntel || 0; c.node.struct = t.id; t.node = c.node.id; }
    this.towers.push(t); this.stats.built++;
    this.ev('place', { tower: t });
    if (c.node) { this.recompute(); this.ev('isolate', { node: c.node.id }); }
    return { ok: true, tower: t };
  }
  upgradeInfo(t) {
    const def = TOWERS[t.type]; if (t.level >= 2) return null;
    if (def.branches) return { branches: Object.entries(def.branches).map(([k, b]) => ({ key: k, ...b })) };
    return { cost: def.up.cost, desc: def.up2 };
  }
  upgrade(t, branch) {
    const def = TOWERS[t.type]; if (t.level >= 2) return false;
    let cost = 0, intel = 0;
    if (def.branches) { const b = def.branches[branch]; cost = b.cost; intel = b.intel; } else cost = def.up.cost;
    if (this.compute < cost) { this.ev('deny', { why: '算力不足' }); return false; }
    if (this.intel < intel) { this.ev('deny', { why: '情报不足（选择分支需要 1 情报）' }); return false; }
    this.compute -= cost; this.intel -= intel; t.spent += cost; t.level = 2; t.branch = branch || null;
    let mhp = t.maxHp;
    if (def.up && def.up.hp) mhp = def.up.hp;
    if (t.type === 'honeypot' && branch === 'A') mhp = 380;
    if (t.type === 'honeypot' && branch === 'B') mhp = 300;
    if (t.type === 'interceptor') mhp = 320; if (t.type === 'sandbox') mhp = 380; if (t.type === 'repair') mhp = 300;
    t.hp += mhp - t.maxHp; t.maxHp = mhp;
    this.ev('upgrade', { tower: t });
    return true;
  }
  reorient(t, dir) {
    if (t.type !== 'interceptor') return false; if (t.enc > 0) { this.ev('deny', { why: '设备被加密，无法调整朝向' }); return false; }
    if (dir === t.facing) return false; t.facing = dir; t.cd = Math.max(t.cd, 1.5); t.recal = 1.5; this.ev('reorient', { tower: t }); return true;
  }
  sell(t) {
    const refund = Math.round(t.spent * 0.6); this.compute += refund;
    this.removeTower(t, false); this.ev('sell', { tower: t, refund });
  }
  removeTower(t, destroyed) {
    t.dead = true; this.towers = this.towers.filter(x => x !== t);
    for (const e of this.enemies) if (e.blockedBy === t.id) { e.blockedBy = 0; e.lured = 0; }
    if (t.node !== undefined) { const n = this.nodes[t.node]; n.struct = null; n.reiso = REISO; n.hold = 0; this.recompute(); this.ev('bypass', { node: n.id, destroyed }); }
    if (destroyed) { this.stats.lost++; this.ev('destroyed', { tower: t }); }
  }
  // ---- 技能 / 道具 ----
  skill(t) {
    const def = TOWERS[t.type]; if (!def.skill || t.skillCd > 0) return false;
    if (t.enc > 0) { this.ev('deny', { why: '设备被加密，无法释放技能' }); return false; }
    t.skillCd = def.skill.cd; this.stats.skills++;
    if (t.type === 'honeypot') {
      const r = t.branch === 'A' ? 3.6 : 1.6; let n = 0;
      for (const e of this.enemies) if (e.alive && !e.flying && (e.lured === t.id || e.blockedBy === t.id || d2(e.x, e.y, t.x, t.y) < r * r) && !e.boss) {
        e.trapT = def.skill.dur; n++; if (t.branch === 'B') { e.markT = 6; e.revealT = 6; }
      }
      this.ev('skill', { tower: t, name: '诱捕', n, r });
    } else if (t.type === 'repair') {
      for (const o of this.towers) if (d2(o.x, o.y, t.x, t.y) <= 9.01) { o.shield = Math.max(o.shield, 180); o.shieldT = def.skill.dur; o.enc = 0; }
      this.ev('skill', { tower: t, name: '冗余切换', r: 3 });
    }
    return true;
  }
  canItem(k, x, y) {
    const it = ITEMS[k]; if (this.itemCd[k] > 0) return { ok: false, why: `${it.name}冷却中` };
    if ((it.res === 'intel' ? this.intel : this.compute) < it.cost) return { ok: false, why: it.res === 'intel' ? '情报不足' : '算力不足' };
    const i = this.map.idx(x, y), ct = this.cellType(x, y);
    if (k === 'isolator') {
      const n = this.nodes.find(n => n.cell === i);
      if (!n) return { ok: false, why: '应急隔离器只能插入交换节点' };
      if (n.struct || n.iso) return { ok: false, why: '节点已被隔离' };
      if (n.reiso > 0) return { ok: false, why: `节点刚恢复直通，${n.reiso.toFixed(1)} 秒后才能再次隔离` };
      if (this.enemies.some(e => e.alive && !e.flying && d2(e.x, e.y, x, y) < 0.5)) return { ok: false, why: '节点上有敌人经过，无法隔离' };
      const r = this.preview(this.blockedSet([i]));
      if (!r.ok) return { ok: false, why: '会封死道路：有入口或敌人将无路可走', cut: r.cut, pv: r };
      return { ok: true, node: n, pv: r };
    }
    if (k === 'downgrade') {
      if (!PASSABLE.has(ct)) return { ok: false, why: '协议降级要投放在链路上' };
      const cells = this.downgradeCells(x, y); const r = this.preview(this.blocked, this.oldSet(cells));
      return { ok: true, cells, pv: r };
    }
    if (k === 'restore') { const t = this.towers.find(t => t.cell === i); if (!t) return { ok: false, why: '备份还原要选择一座塔' }; return { ok: true, tower: t }; }
  }
  downgradeCells(x, y) {
    const out = []; const R = ITEMS.downgrade.radius;
    for (let yy = y - R; yy <= y + R; yy++) for (let xx = x - R; xx <= x + R; xx++) {
      if (Math.abs(xx - x) + Math.abs(yy - y) > R + 0.5) continue; const ct = this.cellType(xx, yy);
      if (ct === T.LINK || ct === T.NODE) out.push(this.map.idx(xx, yy));
    }
    return out;
  }
  useItem(k, x, y) {
    const c = this.canItem(k, x, y); if (!c.ok) { this.ev('deny', { why: c.why, cut: c.cut, x, y }); return c; }
    const it = ITEMS[k]; if (it.res === 'intel') this.intel -= it.cost; else this.compute -= it.cost;
    this.itemCd[k] = it.cd; this.stats.items++;
    if (k === 'isolator') { c.node.iso = { hp: it.hp, maxHp: it.hp, t: it.dur }; this.recompute(); this.ev('isolate', { node: c.node.id, iso: true }); }
    if (k === 'downgrade') { this.downgrades.push({ cells: c.cells, t: it.dur, x, y }); this.recompute(); }
    if (k === 'restore') { const t = c.tower; t.hp = Math.min(t.maxHp, t.hp + t.maxHp * 0.5); t.enc = 0; }
    this.ev('item', { k, x, y });
    return { ok: true };
  }
  // ---- 波次 ----
  startWave() {
    if (this.waveActive || this.wave >= this.waves.length - 1) return;
    if (this.countdown > 0.5 && this.wave >= 0) { const b = Math.round(this.countdown * 1.5); this.compute += b; this.ev('early', { bonus: b }); }
    this.wave++; this.waveActive = true; this.countdown = 0;
    const w = this.waves[this.wave];
    for (const g of w.groups) for (let k = 0; k < g.count; k++) this.spawns.push({ at: this.t + g.delay + k * g.gap, entry: g.entry, type: g.type, hpMul: w.hpMul, boss: g.boss });
    this.spawns.sort((a, b) => a.at - b.at);
    this.ev('wave', { n: this.wave + 1, wave: w });
    if (w.newType) this.ev('newenemy', { type: w.newType });
    if (w.boss) this.ev('bosswarn', { boss: w.boss });
  }
  spawn(type, entryKey, hpMul = 1, at) {
    const ent = this.map.entries.find(e => e.key === entryKey) || this.map.entries[0];
    const isBoss = !!BOSSES[type]; const def = isBoss ? BOSSES[type] : ENEMIES[type];
    const cell = at !== undefined ? at : this.map.idx(ent.x, ent.y); const [cx, cy] = this.cellXY(cell);
    const hp = Math.round(def.hp * (isBoss ? 1 : hpMul));
    const e = { id: this.nextId++, type, boss: isBoss, hp, maxHp: hp, shield: 0, x: cx, y: cy, cell, next: -1, prog: 0, entry: ent.key, alive: true, atkCd: 1, born: this.t, ang: 0, trapT: 0, slowT: 0, markT: 0, revealT: 0, detour: null, blockedBy: 0, lured: 0, phase: 0, skT: 6, sk2: 10, hitT: 0 };
    if (def.flying) {
      e.flying = true; let best = null, bd = 1e9; for (const x of this.map.exits) { const d = d2(x.x, x.y, cx, cy); if (d < bd) { bd = d; best = x; } }
      e.sx = cx; e.sy = cy; e.tx = best.x; e.ty = best.y; e.len = Math.sqrt(bd); e.fp = 0;
    }
    if (type === 'trojan') e.disguised = true;
    if (type === 'zheying') e.latent = true;
    if (type === 'packer') e.skT = 2;
    e.next = this.pickNext(e);
    this.enemies.push(e); if (at === undefined) this.ev('spawn', { e, x: cx, y: cy });
    if (isBoss) this.ev('boss', { e });
    return e;
  }
  pickNext(e) {
    if (e.detour && e.detour.length) { const n = e.detour.shift(); if (!this.blocked.has(n)) return n; e.detour = null; }
    return nextCell(this.map, this.field, e.cell, this.blocked);
  }
  // ---- 主循环 ----
  step() {
    if (this.over) return;
    const dt = DT; this.t += dt;
    // 资源
    if (this.waveActive) this.addCompute(dt * 1.9); else this.addCompute(dt * 0.7);
    for (const k in this.itemCd) this.itemCd[k] = Math.max(0, this.itemCd[k] - dt);
    // 波次
    if (!this.waveActive && this.wave < this.waves.length - 1) { this.countdown -= dt; if (this.countdown <= 0 && !this.noAutoWave) this.startWave(); }
    while (this.spawns.length && this.spawns[0].at <= this.t) { const s = this.spawns.shift(); this.spawn(s.type, s.entry, s.hpMul); }
    if (this.waveActive && !this.spawns.length && !this.enemies.some(e => e.alive)) {
      this.waveActive = false; this.addIntel(1); this.addCompute(20 + this.wave * 2); this.countdown = 14;
      this.ev('waveclear', { n: this.wave + 1 });
      if (this.wave >= this.waves.length - 1) { this.over = 'win'; this.ev('win'); }
    }
    // 节点与地形
    let dirty = false;
    for (const n of this.nodes) {
      n.reiso = Math.max(0, n.reiso - dt);
      if (n.iso) { n.iso.t -= dt; if (n.iso.t <= 0 || n.iso.hp <= 0) { const broke = n.iso.hp <= 0; n.iso = null; n.reiso = REISO; dirty = true; this.ev('bypass', { node: n.id, iso: true, destroyed: broke }); } }
      if (n.struct && this.waveActive) {
        const near = this.enemies.some(e => e.alive && !e.flying && d2(e.x, e.y, n.x, n.y) < 9);
        if (near) { n.hold += dt; if (n.hold >= 14) { n.hold = 0; this.addIntel(1); this.stats.isoHeld++; this.ev('hold', { node: n.id }); } }
      }
    }
    for (const h of this.holes) {
      h.t -= dt;
      if (!h.active && h.t <= h.dur) { if (this.check(this.blockedSet(h.cells)).ok) { h.active = true; dirty = true; this.ev('holeon', { hole: h }); } else if ((h.wait = (h.wait || 0) + dt) < 4.5) { h.t += dt; continue; } else { h.done = true; this.ev('holeoff', { hole: h }); continue; } }
      if (h.t <= 0) { h.done = true; dirty = true; this.ev('holeoff', { hole: h }); }
    }
    this.holes = this.holes.filter(h => !h.done);
    for (const d of this.downgrades) { d.t -= dt; if (d.t <= 0) { d.done = true; dirty = true; } }
    this.downgrades = this.downgrades.filter(d => !d.done);
    for (const z of this.zones) z.t -= dt; this.zones = this.zones.filter(z => z.t > 0);
    if (dirty) this.recompute();
    // 敌人
    for (const e of this.enemies) if (e.alive) this.updEnemy(e, dt);
    // 塔
    for (const t of this.towers) this.updTower(t, dt);
    // 弹道
    for (const s of this.shots) { s.t -= dt; if (s.t <= 0 && !s.done) { s.done = true; this.hitShot(s); } }
    this.shots = this.shots.filter(s => !s.done || this.t - s.end < 0);
    this.towers.filter(t => t.hp <= 0 && !t.dead).forEach(t => this.removeTower(t, true));
    this.enemies = this.enemies.filter(e => e.alive || this.t - e.deadT < 0.0);
  }
  addCompute(v) { this.compute += v; if (v > 0) this.stats.computeGot += v; }
  addIntel(v) { this.intelFrac += v; while (this.intelFrac >= 1) { this.intelFrac -= 1; this.intel += 1; this.stats.intelGot++; } }
  speedOf(e) {
    const def = e.boss ? BOSSES[e.type] : ENEMIES[e.type]; let s = def.speed;
    if (!e.flying && (this.map.cells[e.cell] === T.OLD || this.old.has(e.cell))) s *= 0.5;
    if (e.slowT > 0) s *= 1 - e.slowF;
    for (const z of this.zones) if (z.kind === 'slow' && d2(e.x, e.y, z.x, z.y) < z.r * z.r) s *= 0.6;
    return s;
  }
  updEnemy(e, dt) {
    const def = e.boss ? BOSSES[e.type] : ENEMIES[e.type];
    e.hitT = Math.max(0, e.hitT - dt); e.trapT = Math.max(0, e.trapT - dt); e.slowT = Math.max(0, e.slowT - dt); e.markT = Math.max(0, e.markT - dt); e.revealT = Math.max(0, e.revealT - dt);
    e.atkCd -= dt;
    if (e.boss) this.updBoss(e, dt, def);
    if (e.type === 'packer') { e.skT -= dt; if (e.skT <= 0) { e.skT = def.shieldCd; let n = 0; for (const o of this.enemies) if (o !== e && o.alive && d2(o.x, o.y, e.x, e.y) < 4) { o.shield = Math.max(o.shield, def.shield); n++; } this.ev('pack', { e, n }); } }
    if (e.flying) {
      const sp = this.speedOf(e); e.fp += sp * dt / e.len; const k = Math.min(1, e.fp);
      e.x = e.sx + (e.tx - e.sx) * k; e.y = e.sy + (e.ty - e.sy) * k; e.ang = Math.atan2(e.ty - e.sy, e.tx - e.sx);
      if (k >= 1) this.leak(e);
      return;
    }
    if (e.trapT > 0) return;
    // 远程攻塔（勒索者）
    if (def.ranged && e.atkCd <= 0) {
      let tg = null, best = 1e9;
      for (const t of this.towers) { const dd = d2(t.x, t.y, e.x, e.y); if (dd > def.range * def.range) continue; const sc = dd - (t.type === 'honeypot' ? 100 : 0); if (sc < best) { best = sc; tg = t; } }
      if (tg) { e.atkCd = def.rRate; this.shots.push({ kind: 'ransom', from: e.id, fx: e.x, fy: e.y, tx: tg.x, ty: tg.y, target: tg.id, t: 0.5, dur: 0.5, end: this.t + 0.5, dmg: def.ranged, enc: def.enc }); this.ev('eshot', { e, tower: tg }); }
    }
    // 被阻挡
    if (e.blockedBy) {
      const t = this.towers.find(t => t.id === e.blockedBy);
      if (!t) { e.blockedBy = 0; }
      else {
        if (e.disguised) this.reveal(e);
        if (e.atkCd <= 0 && def.melee) { e.atkCd = def.rate; this.dmgTower(t, def.melee, e); e.lunge = this.t; this.ev('melee', { e, tower: t }); }
        return;
      }
    }
    // 节点冲击（洪泛团）
    if (e.type === 'flood' || e.type === 'wankui') {
      if (e.nodeT !== undefined && e.nodeT !== null) {
        const n = this.nodes[e.nodeT];
        if (!(n.struct || n.iso)) { e.nodeT = null; }
        else if (e.prog <= 0.001 || e.next < 0) {
          if (d2(e.x, e.y, n.x, n.y) < 1.3) {
            e.ang = Math.atan2(n.y - e.y, n.x - e.x);
            if (e.atkCd <= 0) { e.atkCd = def.nodeRate || def.rate; const dmg = def.node || def.melee * 2; this.hitNode(n, dmg, e); e.lunge = this.t; this.ev('nodehit', { e, node: n.id }); }
            return;
          }
        }
      } else if (e.type === 'flood' && (e.scanT = (e.scanT || 0) - dt) <= 0) {
        e.scanT = 0.8; this.floodScan(e);
      }
    }
    // 蜜罐诱敌
    if (!e.lured && !e.boss && (def.melee) && (e.luScan = (e.luScan || 0) - dt) <= 0) {
      e.luScan = 0.5;
      for (const t of this.towers) {
        if (t.type !== 'honeypot') continue; const r = t.branch === 'A' ? 3.6 : TOWERS.honeypot.lure;
        if (d2(t.x, t.y, e.x, e.y) > r * r) continue;
        const used = this.blockLoad(t); const cap = this.cap(t); if (used >= cap) continue;
        const p = this.bfs(e.next >= 0 && e.prog > 0.5 ? e.next : e.cell, t.cell, 6, true);
        if (p) { e.lured = t.id; if (e.prog > 0.5 && e.next >= 0) { e.detour = p.slice(1); } else { e.detour = p.slice(1); if (e.next >= 0 && e.prog > 0) { const c = e.cell; e.cell = e.next; e.next = c; e.prog = 1 - e.prog; e.detour = this.bfs(e.next, t.cell, 7, true) || p; e.detour = e.detour.slice(e.detour[0] === e.next ? 1 : 0); } } this.ev('lure', { e, tower: t }); break; }
      }
    }
    // 移动
    let sp = this.speedOf(e) * dt;
    let guard = 0;
    while (sp > 0 && guard++ < 4) {
      if (e.next < 0) { e.next = this.pickNext(e); if (e.next < 0) break; }
      // 阻挡检查
      const bt = this.blockerAt(e);
      if (bt) { e.blockedBy = bt.id; this.ev('block', { e, tower: bt }); if (e.disguised) this.reveal(e); break; }
      const rem = 1 - e.prog;
      if (sp < rem) { e.prog += sp; sp = 0; } else { sp -= rem; e.prog = 0; e.cell = e.next; e.next = -1; this.arrive(e); if (!e.alive) return; if (e.nodeT !== undefined && e.nodeT !== null && (!e.detour || !e.detour.length)) { e.next = -1; break; } }
    }
    const [ax, ay] = this.cellXY(e.cell);
    if (e.next >= 0) { const [bx, by] = this.cellXY(e.next); e.x = ax + (bx - ax) * e.prog; e.y = ay + (by - ay) * e.prog; const ta = Math.atan2(by - ay, bx - ax); let da = ta - e.ang; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI; e.ang += da * Math.min(1, dt * 8); }
    else { e.x = ax; e.y = ay; }
  }
  blockLoad(t) { let s = 0; for (const e of this.enemies) if (e.alive && (e.blockedBy === t.id || e.lured === t.id)) s += (e.boss ? BOSSES[e.type] : ENEMIES[e.type]).block || 1; return s; }
  cap(t) { if (t.type === 'firewall') return t.level >= 2 ? 3 : 2; if (t.type === 'honeypot') return t.branch === 'A' ? 3 : 1; return 0; }
  blockerAt(e) {
    for (const t of this.towers) {
      if (t.type !== 'firewall' && t.type !== 'honeypot') continue;
      const dd = d2(t.x, t.y, e.x, e.y);
      let near = false;
      if (!t.onNode) near = (e.next === t.cell && e.prog >= 0.3) || (e.cell === t.cell);
      else near = dd < 1.35 && (e.prog >= 0.2 || e.cell !== t.cell);
      if (!near) continue;
      if (e.lured && e.lured !== t.id) continue;
      if (e.lured === t.id) return t;
      const need = (e.boss ? BOSSES[e.type] : ENEMIES[e.type]).block || 1;
      if (this.blockLoad(t) + need <= this.cap(t)) return t;
    }
    return null;
  }
  arrive(e) {
    const ct = this.map.cells[e.cell];
    if (ct === T.EXIT) { this.leak(e); return; }
    if ((ct === T.OLD || this.old.has(e.cell)) && e.disguised) this.reveal(e);
    if (ct === T.NODE && e.type === 'worm' && !e.noRep && !e.copied) {
      e.copied = true; const c = this.spawn('worm', e.entry, e.maxHp / ENEMIES.worm.hp, e.cell); c.noRep = true; c.hp = c.maxHp = e.maxHp; c.prog = 0; c.atkCd = 1.5; this.ev('replicate', { e: c });
    }
    if (e.detour && !e.detour.length) e.detour = null;
  }
  floodScan(e) {
    let best = null, bl = 99;
    for (const n of this.nodes) {
      if (!(n.struct || n.iso)) continue; if (d2(n.x, n.y, e.x, e.y) > 36) continue;
      // 可通行一侧
      for (const [dx, dy] of DIRS) {
        const xx = n.x + dx, yy = n.y + dy; const ct = this.cellType(xx, yy); if (!PASSABLE.has(ct)) continue;
        const j = this.map.idx(xx, yy); if (!isFinite(this.field.dist[j])) continue;
        const p = this.bfs(e.prog > 0.5 && e.next >= 0 ? e.next : e.cell, j, 7, false);
        if (p && p.length < bl) { bl = p.length; best = { n, p }; }
      }
    }
    if (best) {
      e.nodeT = best.n.id;
      const start = best.p[0];
      if (e.next >= 0 && start === e.cell && e.prog > 0) { const c = e.cell; e.cell = e.next; e.next = c; e.prog = 1 - e.prog; }
      e.detour = best.p.slice(1); this.ev('floodseek', { e, node: best.n.id });
    }
  }
  bfs(from, to, maxLen, allowTarget) {
    if (from === to) return [from];
    const prev = new Map([[from, -1]]); let q = [from], depth = 0;
    while (q.length && depth < maxLen) {
      const nq = []; depth++;
      for (const c of q) { const [x, y] = this.cellXY(c);
        for (const [dx, dy] of DIRS) { const xx = x + dx, yy = y + dy; const ct = this.cellType(xx, yy); if (!PASSABLE.has(ct)) continue; const j = this.map.idx(xx, yy);
          if (prev.has(j)) continue; if (this.blocked.has(j) && !(allowTarget && j === to)) continue; prev.set(j, c);
          if (j === to) { const p = [j]; let k = c; while (k !== -1) { p.unshift(k); k = prev.get(k); } return p; } nq.push(j); } }
      q = nq;
    }
    return null;
  }
  leak(e) {
    const def = e.boss ? BOSSES[e.type] : ENEMIES[e.type]; e.alive = false; e.deadT = this.t; e.leaked = true;
    this.integrity = Math.max(0, this.integrity - def.core * 1.25); this.stats.leaks++;
    this.ev('leak', { e, exit: this.exitAt(e) });
    if (this.integrity <= 0 && !this.over) { this.over = 'lose'; this.ev('lose'); }
  }
  exitAt(e) { let b = this.map.exits[0], bd = 1e9; for (const x of this.map.exits) { const d = d2(x.x, x.y, e.x, e.y); if (d < bd) { bd = d; b = x; } } return b.key; }
  reveal(e) { if (e.disguised) { e.disguised = false; this.ev('reveal', { e }); } }
  targetable(e, single) { if (!e.alive) return false; if (single && e.disguised && e.revealT <= 0) return false; if (single && e.latent && e.revealT <= 0) return false; return true; }
  remain(e) { if (e.flying) return Math.sqrt(d2(e.x, e.y, e.tx, e.ty)); const a = this.field.dist[e.cell], b = e.next >= 0 ? this.field.dist[e.next] : a; return isFinite(a) && isFinite(b) ? a + (b - a) * e.prog : 999; }
  dmgEnemy(e, dmg, src, aoe) {
    if (!e.alive) return;
    if (e.markT > 0) dmg *= 1.35;
    if (e.type === 'zheying' && e.phase >= 1) dmg *= 0.6;
    if (e.shield > 0) { const a = Math.min(e.shield, dmg); e.shield -= a; dmg -= a; if (e.shield <= 0) this.ev('shieldbreak', { e }); }
    e.hp -= dmg; e.hitT = 0.15;
    if (e.hp <= 0) this.kill(e, aoe);
  }
  kill(e, aoe) {
    e.alive = false; e.deadT = this.t; this.stats.kills++;
    const def = e.boss ? BOSSES[e.type] : ENEMIES[e.type];
    this.addCompute(def.reward); if (def.intel) this.addIntel(def.intel); if (e.boss) this.addIntel(3);
    if (e.type === 'trojan' && e.disguised) {
      for (const t of this.towers) if (d2(t.x, t.y, e.x, e.y) < 1.6 * 1.6) this.dmgTower(t, ENEMIES.trojan.payload, e);
      this.ev('payload', { e });
    }
    this.ev('kill', { e });
  }
  dmgTower(t, dmg, src) {
    if (t.dead) return;
    if (t.type === 'gate' && t.level >= 2) dmg *= 0.7;
    if (t.shield > 0) { const a = Math.min(t.shield, dmg); t.shield -= a; dmg -= a; }
    t.hp -= dmg; t.hitT = 0.2; t.lastHit = this.t; this.stats.dmgTaken += dmg;
    if (t.type === 'honeypot' && t.branch === 'B' && src && src.alive) { this.dmgEnemy(src, dmg * 0.5, t); src.revealT = Math.max(src.revealT, 2); }
    if (t.hp <= 0) t.hp = 0;
  }
  hitNode(n, dmg, e) {
    if (n.struct) { const t = this.towers.find(t => t.id === n.struct); if (t) this.dmgTower(t, dmg, e); }
    else if (n.iso) { n.iso.hp -= dmg; n.isoHit = this.t; }
  }
  // ---- 塔 ----
  updTower(t, dt) {
    const def = TOWERS[t.type];
    t.cd -= dt; t.skillCd = Math.max(0, t.skillCd - dt); if (t.recal > 0) t.recal -= dt; t.hitT = Math.max(0, t.hitT - dt); t.beamT = Math.max(0, t.beamT - dt);
    if (t.enc > 0) { t.enc -= dt; if (t.enc <= 0) { t.enc = 0; t.encImm = 3; this.ev('decrypt', { tower: t }); } } else if (t.encImm > 0) t.encImm -= dt;
    if (t.shieldT > 0) { t.shieldT -= dt; if (t.shieldT <= 0) t.shield = 0; }
    if (t.type === 'gate' && t.level >= 2 && this.t - (t.lastHit || -9) > 3 && t.hp < t.maxHp) t.hp = Math.min(t.maxHp, t.hp + 14 * dt);
    if (t.enc > 0) return;
    if (t.type === 'firewall') {
      if (t.cd > 0) return;
      const bl = this.enemies.filter(e => e.alive && e.blockedBy === t.id);
      if (!bl.length) return;
      t.cd = def.rate; const dmg = t.level >= 2 ? def.up.dmg : def.dmg;
      for (const e of (t.level >= 2 ? bl : [bl[0]])) { this.dmgEnemy(e, dmg, t); this.shots.push({ kind: 'fw', fx: t.x, fy: t.y, tx: e.x, ty: e.y, t: 0, dur: 0.18, end: this.t + 0.18, done: true }); }
      t.atkT = this.t; this.ev('tshot', { tower: t });
    } else if (t.type === 'interceptor') {
      // 瞄准
      const fa = t.facing * Math.PI / 2; const range = def.range + (t.level >= 2 ? 0.4 : 0);
      const cands = [];
      for (const e of this.enemies) {
        if (!this.targetable(e, true)) continue;
        const dx = e.x - t.x, dy = e.y - t.y, dd = dx * dx + dy * dy; if (dd > range * range || dd < 0.01) continue;
        let da = Math.atan2(dy, dx) - fa; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
        if (Math.abs(da) > def.cone * Math.PI / 180) continue; cands.push(e);
      }
      if (t.branch === 'B') cands.sort((a, b) => (b.flying - a.flying) || (this.speedOf(b) - this.speedOf(a)) || (this.remain(a) - this.remain(b)));
      else cands.sort((a, b) => this.remain(a) - this.remain(b));
      if (cands.length) { const e = cands[0]; const ta = Math.atan2(e.y - t.y, e.x - t.x); let da = ta - t.aim; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI; t.aim += da * Math.min(1, dt * 10); t.tgt = e.id; }
      if (t.cd > 0 || !cands.length) return;
      t.cd = def.rate * (t.branch === 'A' ? 1.25 : 1); t.atkT = this.t;
      if (t.branch === 'A') {
        const e = cands[0]; const ang = Math.atan2(e.y - t.y, e.x - t.x); const L = range + 0.6; const ex = t.x + Math.cos(ang) * L, ey = t.y + Math.sin(ang) * L;
        for (const o of this.enemies) { if (!o.alive) continue; const px = o.x - t.x, py = o.y - t.y; const along = px * Math.cos(ang) + py * Math.sin(ang); const perp = Math.abs(-px * Math.sin(ang) + py * Math.cos(ang)); if (along > 0 && along < L && perp < 0.42 && (this.targetable(o, true) || o.disguised)) this.dmgEnemy(o, 34, t); }
        this.shots.push({ kind: 'beam', fx: t.x, fy: t.y, tx: ex, ty: ey, t: 0, dur: 0.25, end: this.t + 0.25, done: true });
      } else {
        const n = t.branch === 'B' ? 2 : 1;
        for (const e of cands.slice(0, n)) { const dist = Math.sqrt(d2(e.x, e.y, t.x, t.y)); const tt = dist / 14; this.shots.push({ kind: t.branch === 'B' ? 'slow' : 'bolt', fx: t.x, fy: t.y, target: e.id, tx: e.x, ty: e.y, t: tt, dur: tt, end: this.t + tt, dmg: t.level >= 2 ? 30 : def.dmg, air: e.flying }); }
      }
      this.ev('tshot', { tower: t });
    } else if (t.type === 'sandbox') {
      const det = t.level >= 2 ? def.up.detect : def.detect;
      for (const e of this.enemies) if (e.alive && d2(e.x, e.y, t.x, t.y) < det * det) { if (e.disguised || e.latent) { if (e.revealT <= 0) this.ev('detect', { e, tower: t }); e.revealT = 0.6; } }
      if (t.cd > 0) return;
      const range = t.level >= 2 ? def.up.range : def.range; let best = null, br = 1e9;
      for (const e of this.enemies) { if (!e.alive || e.flying) continue; if (d2(e.x, e.y, t.x, t.y) > range * range) continue; const r = this.remain(e); if (r < br) { br = r; best = e; } }
      if (!best) return;
      t.cd = def.rate; t.atkT = this.t; const dist = Math.sqrt(d2(best.x, best.y, t.x, t.y)); const tt = 0.35 + dist * 0.06;
      this.shots.push({ kind: 'aoe', fx: t.x, fy: t.y, tx: best.x, ty: best.y, t: tt, dur: tt, end: this.t + tt, dmg: t.level >= 2 ? def.up.dmg : def.dmg, r: def.aoe, lvl: t.level });
      this.ev('tshot', { tower: t });
    } else if (t.type === 'repair') {
      if (t.cd > 0) return; t.cd = 0.25;
      const range = def.range; const hs = this.towers.filter(o => o !== t && o.hp < o.maxHp && d2(o.x, o.y, t.x, t.y) <= range * range).sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp);
      const n = t.level >= 2 ? 2 : 1; const amt = (t.level >= 2 ? def.up.heal : def.heal) * 0.25;
      t.healing = hs.slice(0, n).map(o => o.id);
      for (const o of hs.slice(0, n)) { o.hp = Math.min(o.maxHp, o.hp + amt); }
      if (hs.length) t.atkT = this.t;
    }
  }
  hitShot(s) {
    if (s.kind === 'bolt' || s.kind === 'slow') {
      const e = this.enemies.find(e => e.id === s.target); if (!e || !e.alive) return;
      this.dmgEnemy(e, s.dmg, null); if (s.kind === 'slow') { e.slowT = 2; e.slowF = 0.45; }
      this.ev('hit', { x: e.x, y: e.y, kind: s.kind, air: e.flying });
    } else if (s.kind === 'aoe') {
      let n = 0;
      for (const e of this.enemies) if (e.alive && !e.flying && d2(e.x, e.y, s.tx, s.ty) < s.r * s.r) { this.dmgEnemy(e, s.dmg, null, true); n++; }
      if (s.lvl >= 2) this.zones.push({ kind: 'slow', x: s.tx, y: s.ty, r: 1.0, t: 2 });
      this.ev('boom', { x: s.tx, y: s.ty, r: s.r, n });
    } else if (s.kind === 'ransom') {
      const t = this.towers.find(t => t.id === s.target); if (!t) return;
      const e = this.enemies.find(e => e.id === s.from);
      this.dmgTower(t, s.dmg, e && e.alive ? e : null);
      if (t.type !== 'honeypot' && !(t.encImm > 0) && t.enc <= 0) { this.ev('encrypt', { tower: t }); t.enc = s.enc; }
      this.ev('thit', { tower: t, kind: 'ransom' });
    }
  }
  // ---- Boss ----
  updBoss(e, dt, def) {
    const hpf = e.hp / e.maxHp;
    if (e.type === 'wankui') {
      if (e.phase === 0 && hpf < 0.5) { e.phase = 1; e.sk2 = 1; this.ev('phase', { e, name: '第二阶段：僵尸群释放' }); }
      e.skT -= dt;
      if (e.skT <= 0 && !e.warn) {
        // 洪峰：选择最近的被隔离节点
        let best = null, bd = 1e9; for (const n of this.nodes) if (n.struct || n.iso) { const d = d2(n.x, n.y, e.x, e.y); if (d < bd) { bd = d; best = n; } }
        e.skT = 12;
        if (best && bd < 100) { e.warn = { node: best.id, t: 2.5, x: best.x, y: best.y }; this.ev('bosswarnfx', { e, x: best.x, y: best.y, name: '洪峰' }); }
      }
      if (e.warn) { e.warn.t -= dt; if (e.warn.t <= 0) { const n = this.nodes[e.warn.node]; this.hitNode(n, 360, e); if (n.iso) n.iso.hp = 0; for (const t of this.towers) if (d2(t.x, t.y, n.x, n.y) < 2.6) this.dmgTower(t, 110, e); this.ev('surge', { e, x: n.x, y: n.y }); e.warn = null; } }
      if (e.phase === 1) { e.sk2 -= dt; if (e.sk2 <= 0) { e.sk2 = 9; for (let k = 0; k < 5; k++) { const w = this.spawn('worm', e.entry, 1.4, e.cell); w.noRep = true; w.prog = 0; w.atkCd = 1 + k * 0.2; } this.ev('swarm', { e }); } }
    } else if (e.type === 'shenlou') {
      if (e.phase === 0 && hpf < 0.5) { e.phase = 1; e.sk2 = 1; this.ev('phase', { e, name: '第二阶段：路由风暴' }); }
      e.skT -= dt;
      if (e.skT <= 0) { e.skT = 13; this.bossHole(e, 3, 8, '伪路由 · 路由黑洞'); }
      if (e.phase === 1) { e.sk2 -= dt; if (e.sk2 <= 0) { e.sk2 = 8; for (const t of this.towers) if (d2(t.x, t.y, e.x, e.y) < 9) { t.shield = 0; t.shieldT = 0; this.dmgTower(t, 45, e); } this.ev('storm', { e, x: e.x, y: e.y }); } }
    } else if (e.type === 'zheying') {
      if (e.phase === 0 && hpf < 0.7) { e.phase = 1; e.latent = false; e.sk2 = 1; this.ev('phase', { e, name: '提权：护甲强化，放出木马' }); }
      if (e.phase === 1 && hpf < 0.35) { e.phase = 2; e.skT = 0.5; this.ev('phase', { e, name: '破坏：锁死运维环' }); }
      if (e.phase >= 1) { e.sk2 -= dt; if (e.sk2 <= 0) { e.sk2 = 9; for (let k = 0; k < 3; k++) { const w = this.spawn('trojan', e.entry, 1.5, e.cell); w.prog = 0; } this.ev('swarm', { e }); } }
      if (e.phase === 2) { e.skT -= dt; if (e.skT <= 0) { e.skT = 16; this.bossHole(e, 4, 12, '破坏 · 锁死运维环'); } }
    }
  }
  // 在 Boss 前方路线上选一段不会封死道路的链路
  bossHole(e, len, dur, name, forceCells) {
    let cells = forceCells;
    if (!cells) {
      const route = routeFrom(this.map, this.field, e.next >= 0 ? e.next : e.cell, this.blocked) || [];
      for (let start = 3; start < route.length - 2 && !cells; start++) {
        const seg = route.slice(start, start + len).filter(c => this.map.cells[c] === T.LINK || this.map.cells[c] === T.OLD);
        if (seg.length < 2) continue;
        if (this.towers.some(t => seg.includes(t.cell))) continue;
        const r = this.check(this.blockedSet(seg)); if (r.ok) cells = seg;
      }
    }
    if (!cells) return false;
    const h = { cells, t: dur + 2.5, dur, active: false, kind: e.type === 'zheying' ? 'lock' : 'hole', name };
    this.holes.push(h); this.ev('bosswarnfx', { e, cells, name });
    return h;
  }
}
