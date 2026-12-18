// 游戏模拟核心 —— 纯逻辑，不依赖 three.js；确定性定帧步进。
import { Grid } from './path.js';
import { MAPS, WAVES } from './maps.js';
import { TOWERS, ENEMIES, BOSSES, ITEMS } from './defs.js';
import { mulberry32, clamp, dist, CELL, TAU } from './util.js';

export const STEP = 1 / 60;
const NODE_REISOLATE_CD = 6;
const RW = (cells) => cells * CELL; // 格数 -> 世界单位

let uid = 1;
const nid = () => uid++;

export function createGame(mapId, opts = {}) {
  uid = 1; // 每个对局实体 ID 从 1 重新计数，保证跨对局可复现
  const def = MAPS.find(m => m.id === mapId);
  const grid = new Grid(def);
  const g = {
    mapId, def, grid,
    time: 0, speed: 1, paused: false,
    phase: 'prep', phaseTimer: opts.prepTime ?? 20,
    compute: opts.compute ?? 300, intel: opts.intel ?? 45, integrity: 100,
    waveIndex: -1, spawnQueue: [], waveActive: false,
    towers: [], enemies: [], projectiles: [], effects: [],
    towerAtCell: new Map(),
    blocked: new Set(),
    costMods: new Map(),
    slowCells: new Map(), // key -> until (protocol downgrade area)
    nodeState: new Map(), // key -> {isolated, towerId, isolator, cooldownUntil}
    routes: {}, routeVersion: 0,
    rng: mulberry32(opts.seed ?? 12345),
    events: [], log: [],
    stats: { kills: 0, leaked: 0, computeEarned: 0, intelEarned: 0, built: 0, lost: 0, waves: 0 },
    over: false, won: false,
    bossRef: null,
    itemCd: {}, blackholes: new Map(), locks: new Map(),
    demo: opts.demo ?? null,
    timeScale: 1,
  };
  for (const n of grid.nodes) g.nodeState.set(n.key, { isolated: false, towerId: 0, isolator: null, cooldownUntil: 0, intelNoted: false });
  recomputeRoutes(g);
  logMsg(g, `守护进程已接管「${def.name}」。${def.org}。`, 'sys');
  return g;
}

export function logMsg(g, text, kind = 'info') {
  g.log.push({ t: g.time, text, kind });
  if (g.log.length > 200) g.log.shift();
  g.events.push({ type: 'log', text, kind });
}

function emit(g, ev) { g.events.push(ev); }

// ---------- 路由 ----------
export function recomputeRoutes(g) {
  g.routes = g.grid.computeRoutes(g.blocked, g.costMods);
  g.routeVersion++;
  emit(g, { type: 'reroute' });
  // 场上地面敌人重新寻路
  for (const e of g.enemies) {
    if (e.flying || e.dead) continue;
    repathEnemy(g, e);
  }
}

function repathEnemy(g, e) {
  const grid = g.grid;
  // 从“正在前往的格”重新寻路；若该格已不可通行，则从当前格寻路
  const nw = e.path[e.wp];
  let from = null;
  if (nw && grid.passable(nw.x, nw.y, g.blocked)) from = nw;
  else if (grid.passable(e.cell.x, e.cell.y, g.blocked)) from = e.cell;
  if (!from) return;
  const r = grid.findPath(from, g.blocked, g.costMods, { forceStart: true });
  if (!r) return;
  // 保持Waypoint为中心点的折线运动：先走到当前格/前往格中心，再沿新路，避免斜穿障碍角
  const sameCell = from.x === e.cell.x && from.y === e.cell.y;
  if (sameCell) {
    e.path = r.path;
    e.wp = 0; // 先回到当前格中心，再沿新路前进
  } else {
    e.path = [e.cell, ...r.path];
    e.wp = 1; // 先走向正在前往的格（r.path[0]），再沿新路
  }
  e.exitKey = r.exitKey;
  e.repathFlash = 0.6;
}

// 连通性校验（含场上地面敌人所在格）
function checkConnectivity(g, extraBlockedKey = null) {
  const blocked = extraBlockedKey ? new Set([...g.blocked, extraBlockedKey]) : g.blocked;
  const starts = [];
  for (const e of g.enemies) {
    if (e.flying || e.dead) continue;
    starts.push(e.cell);
    const nw = e.path[e.wp];
    if (nw) starts.push(nw);
  }
  return g.grid.connectivity(blocked, g.costMods, starts);
}

// ---------- 节点隔离 ----------
export function isolateNode(g, node, source) {
  // source: {kind:'tower', towerId} | {kind:'isolator', hp, until}
  const st = g.nodeState.get(node.key);
  st.isolated = true;
  st.intelNoted = false;
  if (source.kind === 'tower') st.towerId = source.towerId;
  else st.isolator = { hp: source.hp, until: source.until, maxHp: source.hp };
  g.blocked.add(node.key);
  emit(g, { type: 'isolate', x: node.x, y: node.y });
  logMsg(g, `节点「${node.name}」已隔离，相关入口路线重新收敛。`, 'warn');
  recomputeRoutes(g);
}

export function unisolateNode(g, node, reason) {
  const st = g.nodeState.get(node.key);
  if (!st.isolated) return;
  st.isolated = false; st.towerId = 0; st.isolator = null;
  st.cooldownUntil = g.time + NODE_REISOLATE_CD;
  g.blocked.delete(node.key);
  emit(g, { type: 'unisolate', x: node.x, y: node.y });
  logMsg(g, `节点「${node.name}」${reason}，设备旁路直通，道路重新打开。`, 'warn');
  recomputeRoutes(g);
}

export function nodeIsolated(g, x, y) {
  const st = g.nodeState.get(x + ',' + y);
  return st ? st.isolated : false;
}

// ---------- 部署 / 升级 / 撤下 ----------
export function canPlace(g, type, x, y) {
  const def = TOWERS[type];
  const c = g.grid.at(x, y);
  const cellKey = x + ',' + y;
  if (g.towerAtCell.has(cellKey)) return { ok: false, reason: '该位置已有设备' };
  const isNode = c === 'N';
  const isLink = c === '#' || c === '=';
  const isPlatform = c === 'P';
  if (def.place.includes('node') && !def.place.includes('link') && !isNode) return { ok: false, reason: '网闸只能部署在交换节点上' };
  if (def.place.includes('link') && !def.place.includes('node') && !isLink) return { ok: false, reason: '蜜罐只能部署在链路上' };
  if (def.place.includes('platform') && !isPlatform) return { ok: false, reason: '该塔只能部署在设备平台上' };
  if (def.place.includes('link') && def.place.includes('node') && !isLink && !isNode) return { ok: false, reason: '防火墙只能部署在链路或交换节点上' };
  // 入口出口之外
  for (const e of Object.values(g.grid.entrances)) if (e.x === x && e.y === y) return { ok: false, reason: '不能部署在入口上' };
  for (const e of Object.values(g.grid.exits)) if (e.x === x && e.y === y) return { ok: false, reason: '不能部署在出口上' };
  if (isNode) {
    const st = g.nodeState.get(cellKey);
    if (st.isolated) return { ok: false, reason: '该节点已被隔离' };
    if (g.time < st.cooldownUntil) return { ok: false, reason: `节点恢复直通后的隔离间隔中（${Math.ceil(st.cooldownUntil - g.time)}s）` };
  }
  return { ok: true, isNode, isLink, isPlatform };
}

export function deployCost(g, type, x, y) {
  const def = TOWERS[type];
  const c = g.grid.at(x, y);
  if (c === 'N' && def.nodeCost) return def.nodeCost;
  return def.cost;
}

export function deployTower(g, type, x, y, facing = 0) {
  const chk = canPlace(g, type, x, y);
  if (!chk.ok) return chk;
  const def = TOWERS[type];
  const cost = deployCost(g, type, x, y);
  if ((cost.compute ?? 0) > g.compute) return { ok: false, reason: '算力不足' };
  if ((cost.intel ?? 0) > g.intel) return { ok: false, reason: '情报不足' };
  const isNode = chk.isNode;
  if (isNode) {
    const conn = checkConnectivity(g, x + ',' + y);
    if (!conn.ok) return { ok: false, reason: '无法部署：' + conn.reason };
  }
  g.compute -= cost.compute ?? 0;
  g.intel -= cost.intel ?? 0;
  const lvl = def.levels ? def.levels[0] : def;
  const t = {
    id: nid(), type, x, y, level: 1, branch: null,
    hp: lvl.hp, maxHp: lvl.hp,
    facing, cooldown: 0, skillCd: 0, encrypted: 0, shield: 0,
    blockedSet: new Set(), invest: { compute: cost.compute ?? 0, intel: cost.intel ?? 0 },
    kills: 0, dmgDealt: 0, bornAt: g.time, flash: 0, healFlash: 0, attackAnim: 0,
    debuffT: 0,
  };
  g.towers.push(t);
  g.towerAtCell.set(x + ',' + y, t.id);
  g.stats.built++;
  emit(g, { type: 'deploy', towerId: t.id, x, y, ttype: type });
  logMsg(g, `已部署「${def.name}」于 (${x},${y})。`, 'good');
  if (isNode) {
    const node = g.grid.nodeByKey.get(x + ',' + y);
    isolateNode(g, node, { kind: 'tower', towerId: t.id });
  }
  return { ok: true, tower: t };
}

export function towerById(g, id) { return g.towers.find(t => t.id === id); }

export function upgradeTower(g, towerId, branch = null) {
  const t = towerById(g, towerId);
  if (!t) return { ok: false, reason: '塔不存在' };
  const def = TOWERS[t.type];
  if (t.level >= 2) return { ok: false, reason: '已是最高等级' };
  const cost = def.upCost;
  if ((cost.compute ?? 0) > g.compute) return { ok: false, reason: '算力不足' };
  if ((cost.intel ?? 0) > g.intel) return { ok: false, reason: '情报不足（升级分支需要情报）' };
  if (def.branches && !branch) return { ok: false, reason: '请选择升级分支', needBranch: true };
  g.compute -= cost.compute ?? 0;
  g.intel -= cost.intel ?? 0;
  t.level = 2;
  t.invest.compute += cost.compute ?? 0;
  t.invest.intel += cost.intel ?? 0;
  if (def.branches) {
    t.branch = branch;
    const b = def.branches[branch];
    if (b.hp) { const oldMax = t.maxHp; t.maxHp = b.hp; t.hp = Math.min(t.maxHp, t.hp + (b.hp - oldMax)); }
  } else if (def.levels) {
    const l2 = def.levels[1];
    const ratio = t.hp / t.maxHp;
    t.maxHp = l2.hp;
    t.hp = Math.max(t.hp, l2.hp * ratio);
  }
  emit(g, { type: 'upgrade', towerId: t.id, branch });
  logMsg(g, `「${def.name}」升级至 2 级${t.branch ? '（' + def.branches[t.branch].name + '）' : ''}。`, 'good');
  return { ok: true };
}

export function sellTower(g, towerId) {
  const t = towerById(g, towerId);
  if (!t) return { ok: false, reason: '塔不存在' };
  const refund = Math.floor(t.invest.compute * 0.6);
  g.compute += refund;
  removeTower(g, t, '撤下');
  logMsg(g, `已撤下「${TOWERS[t.type].name}」，返还算力 ${refund}。`, 'info');
  return { ok: true, refund };
}

function removeTower(g, t, reason) {
  const idx = g.towers.indexOf(t);
  if (idx >= 0) g.towers.splice(idx, 1);
  g.towerAtCell.delete(t.x + ',' + t.y);
  // 释放被它阻挡的敌人
  for (const e of g.enemies) if (e.blockedBy === t.id) { e.blockedBy = 0; e.state = 'march'; }
  // 节点上的塔移除 → 解除隔离
  if (g.grid.at(t.x, t.y) === 'N') {
    const node = g.grid.nodeByKey.get(t.x + ',' + t.y);
    const st = g.nodeState.get(node.key);
    if (st.isolated && st.towerId === t.id) unisolateNode(g, node, reason === '摧毁' ? '被摧毁' : '被撤下');
  }
  emit(g, { type: 'towerRemoved', x: t.x, y: t.y, ttype: t.type, reason });
}

function damageTower(g, t, dmg, src) {
  if (t.dead) return;
  let d = dmg;
  if (t.debuffT > 0) d *= 1.3;
  if (t.shield > 0) {
    const absorbed = Math.min(t.shield, d);
    t.shield -= absorbed; d -= absorbed;
    emit(g, { type: 'shieldHit', x: t.x, y: t.y });
  }
  t.hp -= d;
  t.flash = 0.25;
  emit(g, { type: 'towerHit', x: t.x, y: t.y, dmg: d });
  if (t.hp <= 0) {
    t.dead = true;
    g.stats.lost++;
    logMsg(g, `「${TOWERS[t.type].name}」(${t.x},${t.y}) 被摧毁！`, 'bad');
    emit(g, { type: 'towerDestroyed', x: t.x, y: t.y, ttype: t.type });
    removeTower(g, t, '摧毁');
  }
}

// ---------- 技能 ----------
export function castSkill(g, towerId) {
  const t = towerById(g, towerId);
  if (!t) return { ok: false, reason: '塔不存在' };
  const def = TOWERS[t.type];
  if (!def.skill) return { ok: false, reason: '该塔没有主动技能' };
  if (t.skillCd > 0) return { ok: false, reason: `技能冷却中（${Math.ceil(t.skillCd)}s）` };
  if (t.encrypted > 0) return { ok: false, reason: '塔被加密，无法释放技能' };
  t.skillCd = def.skill.cd;
  const w = g.grid.cellToWorld(t.x, t.y);
  if (t.type === 'honeypot') {
    // 诱捕：困住范围内被诱敌的敌人
    let n = 0;
    for (const e of g.enemies) {
      if (e.dead || e.flying) continue;
      if (dist(e.x, e.z, w.x, w.z) <= RW(t.branch === 'a' ? 5.6 : 3.6)) {
        if (true) {
          e.rooted = Math.max(e.rooted, def.skill.dur);
          n++;
          emit(g, { type: 'root', enemyId: e.id });
        }
      }
    }
    emit(g, { type: 'skill', towerId: t.id, skill: 'trap', x: t.x, y: t.y, n });
    logMsg(g, `蜜罐释放「诱捕」，困住 ${n} 个敌人。`, 'good');
  } else if (t.type === 'repair') {
    // 冗余切换：护盾 + 解除加密
    let n = 0;
    for (const o of g.towers) {
      if (o.id === t.id) continue;
      const ow = g.grid.cellToWorld(o.x, o.y);
      if (dist(ow.x, ow.z, w.x, w.z) <= RW(def.skill.range)) {
        o.shield = Math.max(o.shield, def.skill.shield);
        o.encrypted = 0;
        n++;
        emit(g, { type: 'shieldUp', x: o.x, y: o.y });
      }
    }
    t.shield = Math.max(t.shield, def.skill.shield * 0.5);
    emit(g, { type: 'skill', towerId: t.id, skill: 'failover', x: t.x, y: t.y, n });
    logMsg(g, `修复进程释放「冗余切换」，为 ${n} 座友塔提供护盾并解除加密。`, 'good');
  }
  return { ok: true };
}

// ---------- 道具 ----------
export function itemTargetCheck(g, itemId, x, y, towerId = null) {
  const item = ITEMS[itemId];
  if (itemId === 'isolator') {
    const c = g.grid.at(x, y);
    if (c !== 'N') return { ok: false, reason: '应急隔离器只能插入交换节点' };
    const st = g.nodeState.get(x + ',' + y);
    if (st.isolated) return { ok: false, reason: '该节点已被隔离' };
    if (g.time < st.cooldownUntil) return { ok: false, reason: '节点隔离间隔中' };
    const conn = checkConnectivity(g, x + ',' + y);
    if (!conn.ok) return { ok: false, reason: '无法插入：' + conn.reason };
    return { ok: true };
  }
  if (itemId === 'downgrade') {
    const c = g.grid.at(x, y);
    if (c !== '#' && c !== '=' && c !== 'N') return { ok: false, reason: '协议降级只能投放到链路上' };
    return { ok: true };
  }
  if (itemId === 'restore') {
    const t = towerById(g, towerId);
    if (!t) return { ok: false, reason: '请选择一座塔' };
    return { ok: true };
  }
  return { ok: false, reason: '未知道具' };
}

export function useItem(g, itemId, x, y, towerId = null) {
  const item = ITEMS[itemId];
  const chk = itemTargetCheck(g, itemId, x, y, towerId);
  if (!chk.ok) return chk;
  if (item.res === 'intel' ? g.intel < item.cost : g.compute < item.cost) {
    return { ok: false, reason: (item.res === 'intel' ? '情报' : '算力') + '不足' };
  }
  if (g.itemCd && (g.itemCd[itemId] ?? 0) > g.time) return { ok: false, reason: '道具冷却中' };
  if (item.res === 'intel') g.intel -= item.cost; else g.compute -= item.cost;
  g.itemCd = g.itemCd || {};
  g.itemCd[itemId] = g.time + item.cd;
  if (itemId === 'isolator') {
    const node = g.grid.nodeByKey.get(x + ',' + y);
    isolateNode(g, node, { kind: 'isolator', hp: item.hp, until: g.time + item.dur });
    emit(g, { type: 'item', item: itemId, x, y });
    logMsg(g, `应急隔离器已插入节点「${node.name}」（${item.dur}s）。`, 'good');
  } else if (itemId === 'downgrade') {
    const until = g.time + item.dur;
    const r = Math.ceil(item.radius);
    let n = 0;
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      const cx = x + dx, cy = y + dy;
      if (dx * dx + dy * dy > item.radius * item.radius) continue;
      const c = g.grid.at(cx, cy);
      if (c === '#' || c === '=' || c === 'N') {
        g.costMods.set(cx + ',' + cy, 2.5);
        g.slowCells.set(cx + ',' + cy, until);
        n++;
      }
    }
    emit(g, { type: 'item', item: itemId, x, y, r: item.radius });
    logMsg(g, `协议降级已投放，${n} 段链路降级为旧协议（${item.dur}s），敌人重新选择路线。`, 'good');
    recomputeRoutes(g);
  } else if (itemId === 'restore') {
    const t = towerById(g, towerId);
    const heal = Math.floor(t.maxHp * item.healFrac);
    t.hp = Math.min(t.maxHp, t.hp + heal);
    t.encrypted = 0;
    t.healFlash = 0.6;
    emit(g, { type: 'item', item: itemId, x: t.x, y: t.y });
    emit(g, { type: 'heal', x: t.x, y: t.y });
    logMsg(g, `备份还原：${TOWERS[t.type].name} 恢复 ${heal} 生命并解除加密。`, 'good');
  }
  return { ok: true };
}

// ---------- 敌人生成 ----------
function spawnEnemy(g, type, entranceKey, opts = {}) {
  const def = ENEMIES[type] || BOSSES[type];
  const isBoss = !!BOSSES[type];
  const ent = g.grid.entrances[entranceKey];
  if (!ent) return null;
  const w = g.grid.cellToWorld(ent.x, ent.y);
  const e = {
    id: nid(), type, boss: isBoss, def,
    x: w.x, z: w.z, y: 0,
    cell: { x: ent.x, y: ent.y },
    path: [], wp: 1, exitKey: null,
    hp: def.hp * (opts.hpScale ?? 1), maxHp: def.hp * (opts.hpScale ?? 1),
    speed: def.speed, baseSpeed: def.speed,
    slowT: 0, slowFactor: 1, rooted: 0,
    shield: 0, revealed: false, disguised: type === 'trojan',
    blockedBy: 0, state: 'march', attackCd: 0, targetTower: 0,
    tauntTarget: 0, forceTarget: 0,
    enteredNodes: new Set(), isCopy: !!opts.isCopy,
    flying: !!def.flying, flyingT: 0,
    enterT: 0, flash: 0, dead: false, leak: false,
    remain: 999, repathFlash: 0, animT: g.rng() * 10,
    phase: 1, phaseTimer: 0, specialCd: 4, spawnCd: 5,
    smashNode: null, smashPath: null,
    scale: def.scale ?? 1,
    hitFlash: 0, facing: 0, attackAnim: 0,
  };
  if (e.flying) {
    // 飞行：直线飞向最近出口
    let best = null, bd = Infinity;
    for (const [k, ex] of Object.entries(g.grid.exits)) {
      const ew = g.grid.cellToWorld(ex.x, ex.y);
      const d = dist(w.x, w.z, ew.x, ew.z);
      if (d < bd) { bd = d; best = { k, ex, ew }; }
    }
    e.exitKey = best.k;
    e.flyTarget = best.ew;
    e.path = [{ x: ent.x, y: ent.y }];
  } else {
    const route = g.routes[entranceKey];
    if (!route) return null;
    e.path = route.path.map(p => ({ ...p }));
    e.exitKey = route.exitKey;
    e.wp = 1;
  }
  g.enemies.push(e);
  emit(g, { type: 'spawn', enemyId: e.id, etype: type, x: ent.x, y: ent.y, boss: isBoss });
  if (isBoss) {
    g.bossRef = e.id;
    logMsg(g, `⚠ ${def.name}（${def.title}）正在接近！`, 'bad');
    emit(g, { type: 'bossSpawn', enemyId: e.id, etype: type });
  }
  return e;
}

// ---------- 波次 ----------
export function startWave(g, index) {
  const waves = WAVES[g.mapId];
  if (index >= waves.length) return;
  g.waveIndex = index;
  const w = waves[index];
  g.spawnQueue = [];
  for (const grp of w.groups) {
    for (let k = 0; k < grp.n; k++) {
      g.spawnQueue.push({ t: grp.t, e: grp.e, at: g.time + (grp.d ?? 0) + k * grp.gap });
    }
  }
  if (w.boss) {
    const bossEnt = { map1: 'A', map2: 'B', map3: 'A' }[g.mapId];
    g.spawnQueue.push({ t: w.boss, e: bossEnt, at: g.time + 1.5, boss: true });
  }
  g.spawnQueue.sort((a, b) => a.at - b.at);
  g.phase = 'wave';
  g.waveActive = true;
  g._floodWarned = false;
  const names = { map1: '分段内网', map2: '骨干流域', map3: '气隙深层' };
  logMsg(g, `第 ${index + 1} 波来袭${w.flood ? ' —— 洪峰！三入口同时大量出兵！' : ''}。`, w.flood || w.boss ? 'bad' : 'warn');
  emit(g, { type: 'waveStart', index, flood: !!w.flood, boss: w.boss ?? null });
}

function updateWaves(g, dt) {
  const waves = WAVES[g.mapId];
  if (g.phase === 'prep' || g.phase === 'break') {
    g.phaseTimer -= dt;
    // 洪峰波次提前预警
    const next = waves[g.waveIndex + 1];
    if (next && next.flood && !g._floodWarned && g.phaseTimer <= 3.5) {
      g._floodWarned = true;
      emit(g, { type: 'floodWarn', wave: g.waveIndex + 2 });
      logMsg(g, '情报提示：下一波为「洪峰」，三入口将同时大量出兵！', 'bad');
    }
    if (g.phaseTimer <= 0) {
      startWave(g, g.waveIndex + 1);
    }
    return;
  }
  if (g.phase === 'wave') {
    while (g.spawnQueue.length && g.spawnQueue[0].at <= g.time) {
      const s = g.spawnQueue.shift();
      spawnEnemy(g, s.t, s.e);
    }
    if (!g.spawnQueue.length && !g.enemies.length) {
      // 波次结束
      g.stats.waves++;
      const bonusC = 30 + g.waveIndex * 6, bonusI = 10 + g.waveIndex;
      g.compute += bonusC; g.intel += bonusI;
      g.stats.computeEarned += bonusC; g.stats.intelEarned += bonusI;
      logMsg(g, `第 ${g.waveIndex + 1} 波已清剿。奖励算力 +${bonusC}，情报 +${bonusI}。`, 'good');
      emit(g, { type: 'waveClear', index: g.waveIndex });
      if (g.waveIndex >= waves.length - 1) {
        g.phase = 'won'; g.over = true; g.won = true;
        logMsg(g, '全部波次已抵御，汐域中枢安全。', 'good');
        emit(g, { type: 'gameOver', won: true });
      } else {
        g.phase = 'break';
        g.phaseTimer = 12;
      }
    }
  }
}

// ---------- 敌人更新 ----------
function enemySpeed(g, e) {
  let s = e.baseSpeed;
  if (e.slowT > 0) s *= e.slowFactor;
  // 旧链路/降级区域减速
  const c = g.grid.at(e.cell.x, e.cell.y);
  if (c === '=' || g.slowCells.has(e.cell.x + ',' + e.cell.y)) s *= 0.55;
  if (e.boss && e.type === 'zhieying' && e.phase === 1) s *= 0.7;
  return s;
}

function updateEnemy(g, e, dt) {
  if (e.dead) return;
  e.animT += dt;
  if (e.flash > 0) e.flash -= dt;
  if (e.hitFlash > 0) e.hitFlash -= dt;
  if (e.repathFlash > 0) e.repathFlash -= dt;
  if (e.slowT > 0) e.slowT -= dt;
  if (e.rooted > 0) e.rooted -= dt;
  if (e.enterT < 1) e.enterT = Math.min(1, e.enterT + dt * 3);

  // 旧链路/降级区域使木马显形
  const c = g.grid.at(e.cell.x, e.cell.y);
  if ((c === '=' || g.slowCells.has(e.cell.x + ',' + e.cell.y)) && e.disguised) revealEnemy(g, e, '旧协议链路');

  if (e.flying) { updateFlying(g, e, dt); return; }

  // Boss 特殊行为
  if (e.boss) updateBoss(g, e, dt);

  // 洪泛团：寻找可冲击的隔离节点
  if (e.type === 'flood' && e.state === 'march') {
    e.smashCd = (e.smashCd ?? 2) - dt;
    if (e.smashCd <= 0) {
      e.smashCd = 2.5;
      const node = findSmashTarget(g, e);
      if (node) startSmash(g, e, node);
    }
  }
  if (e.state === 'smash') { updateSmash(g, e, dt); return; }

  // 被阻挡
  if (e.blockedBy) {
    const t = towerById(g, e.blockedBy);
    if (!t || t.dead) { e.blockedBy = 0; e.state = 'march'; }
    else {
      e.state = 'blocked';
      // 蜜罐诱敌
      const hp = findHoneypot(g, e);
      if (hp && hp.id !== t.id) {
        releaseBlock(g, e);
        e.forceTarget = hp.id; e.tauntTarget = hp.id;
        pathToTower(g, e, hp);
      } else {
        // 近战攻击挡住它的塔
        e.attackCd -= dt;
        if (e.attackCd <= 0 && e.def.melee) {
          e.attackCd = e.def.melee.interval;
          damageTower(g, t, e.def.melee.dmg, e);
          emit(g, { type: 'enemyAttack', enemyId: e.id, towerId: t.id, x: t.x, y: t.y });
          e.attackAnim = 0.3;
        }
        if (e.attackAnim > 0) e.attackAnim -= dt;
      }
      return;
    }
  }

  // 强制目标（被蜜罐诱敌）
  if (e.forceTarget) {
    const t = towerById(g, e.forceTarget);
    if (!t || t.dead) { e.forceTarget = 0; e.tauntTarget = 0; repathEnemy(g, e); }
    else {
      const tw = g.grid.cellToWorld(t.x, t.y);
      const d = dist(e.x, e.z, tw.x, tw.z);
      const range = RW(e.def.melee?.range ?? 1.5);
      if (d <= range) {
        e.attackCd -= dt;
        if (e.attackCd <= 0 && e.def.melee) {
          e.attackCd = e.def.melee.interval;
          damageTower(g, t, e.def.melee.dmg, e);
          emit(g, { type: 'enemyAttack', enemyId: e.id, towerId: t.id, x: t.x, y: t.y });
          e.attackAnim = 0.3;
        }
        if (e.attackAnim > 0) e.attackAnim -= dt;
        return;
      }
      // 向蜜罐移动
      moveAlongPath(g, e, dt);
      return;
    }
  }

  // 勒索者：边移动边远程攻塔
  if (e.def.ranged) {
    e.attackCd -= dt;
    if (e.attackCd <= 0) {
      const target = pickRangedTowerTarget(g, e);
      if (target) {
        e.attackCd = e.def.ranged.interval;
        const tw = g.grid.cellToWorld(target.x, target.y);
        g.projectiles.push({
          id: nid(), from: 'enemy', x: e.x, z: e.z, y: 0.8,
          targetId: target.id, targetKind: 'tower',
          tx: tw.x, tz: tw.z, speed: 9 * CELL, dmg: e.def.ranged.dmg,
          encrypt: e.def.ranged.encrypt, color: 0xff5a7a, kind: 'ransom',
        });
        emit(g, { type: 'enemyShoot', enemyId: e.id, towerId: target.id });
        e.attackAnim = 0.3;
      } else e.attackCd = 0.3;
    }
    if (e.attackAnim > 0) e.attackAnim -= dt;
  }

  // 加壳器光环
  if (e.def.aura) {
    e.auraCd = (e.auraCd ?? 0) - dt;
    if (e.auraCd <= 0) {
      e.auraCd = e.def.aura.interval;
      for (const o of g.enemies) {
        if (o.dead || o.id === e.id) continue;
        if (dist(o.x, o.z, e.x, e.z) <= RW(e.def.aura.radius)) {
          o.shield = Math.max(o.shield, e.def.aura.shield);
        }
      }
      emit(g, { type: 'aura', enemyId: e.id, x: e.x, z: e.z, r: e.def.aura.radius });
    }
  }

  // 移动
  if (e.rooted > 0) return;
  moveAlongPath(g, e, dt);
}

function revealEnemy(g, e, why) {
  if (!e.disguised && e.revealed) return;
  e.disguised = false;
  e.revealed = true;
  emit(g, { type: 'reveal', enemyId: e.id, why });
}

function findHoneypot(g, e) {
  let best = null, bd = Infinity;
  for (const t of g.towers) {
    if (t.type !== 'honeypot' || t.dead) continue;
    const def = TOWERS.honeypot;
    const radius = RW(t.branch === 'a' ? def.branches.a.taunt : def.taunt);
    const tw = g.grid.cellToWorld(t.x, t.y);
    const d = dist(e.x, e.z, tw.x, tw.z);
    if (d <= radius && d < bd) { bd = d; best = t; }
  }
  return best;
}

function pathToTower(g, e, t) {
  const path = findPathToCell(g, e.cell, { x: t.x, y: t.y });
  if (path) { e.path = path; e.wp = 1; }
}

function findPathToCell(g, from, target) {
  // BFS/Dijkstra 到指定格
  const grid = g.grid;
  const dist = new Map(), prev = new Map();
  const sk = grid.key(from.x, from.y);
  dist.set(sk, 0);
  const pq = [[0, from.x, from.y]];
  const tk = grid.key(target.x, target.y);
  while (pq.length) {
    pq.sort((a, b) => a[0] - b[0]);
    const [d, x, y] = pq.shift();
    const k = grid.key(x, y);
    if (d > (dist.get(k) ?? Infinity) + 1e-9) continue;
    if (k === tk) {
      const path = [];
      let cur = k;
      while (cur) { const [px, py] = cur.split(',').map(Number); path.push({ x: px, y: py }); cur = prev.get(cur); }
      return path.reverse();
    }
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (!grid.passable(nx, ny, g.blocked)) continue;
      const nd = d + grid.cost(nx, ny, g.costMods);
      const nk = grid.key(nx, ny);
      if (nd < (dist.get(nk) ?? Infinity) - 1e-9) { dist.set(nk, nd); prev.set(nk, k); pq.push([nd, nx, ny]); }
    }
  }
  return null;
}

function pickRangedTowerTarget(g, e) {
  const range = RW(e.def.ranged.range);
  let best = null, bestScore = -Infinity;
  for (const t of g.towers) {
    if (t.dead) continue;
    const tw = g.grid.cellToWorld(t.x, t.y);
    const d = dist(e.x, e.z, tw.x, tw.z);
    if (d > range) continue;
    let score = -d;
    if (t.type === 'honeypot') score += 100; // 优先攻击蜜罐
    if (score > bestScore) { bestScore = score; best = t; }
  }
  return best;
}

function tryBlock(g, e) {
  // 检查下一 Waypoint 格是否有可阻挡的塔
  const nw = e.path[e.wp];
  if (!nw) return false;
  const tId = g.towerAtCell.get(nw.x + ',' + nw.y);
  if (tId) {
    const t = towerById(g, tId);
    if (t && t.type === 'firewall' && g.grid.at(t.x, t.y) !== 'N') {
      const cap = t.level === 2 ? TOWERS.firewall.levels[1].block : TOWERS.firewall.block;
      const used = [...t.blockedSet].reduce((s, id) => {
        const en = g.enemies.find(x => x.id === id);
        return s + (en ? (en.def.blockCost ?? 1) : 0);
      }, 0);
      if (used + (e.def.blockCost ?? 1) <= cap) {
        t.blockedSet.add(e.id);
        e.blockedBy = t.id;
        e.state = 'blocked';
        e.attackCd = 0.3;
        if (e.disguised) revealEnemy(g, e, '被阻挡');
        emit(g, { type: 'block', enemyId: e.id, towerId: t.id });
        return true;
      }
    }
  }
  // 节点上的防火墙拦截相邻链路敌人
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const nx = e.cell.x + dx, ny = e.cell.y + dy;
    if (g.grid.at(nx, ny) !== 'N') continue;
    const nid2 = g.towerAtCell.get(nx + ',' + ny);
    if (!nid2) continue;
    const t = towerById(g, nid2);
    if (!t || t.type !== 'firewall') continue;
    const cap = t.level === 2 ? TOWERS.firewall.nodeBlock + 1 : TOWERS.firewall.nodeBlock;
    const used = [...t.blockedSet].reduce((s, id) => {
      const en = g.enemies.find(x => x.id === id);
      return s + (en ? (en.def.blockCost ?? 1) : 0);
    }, 0);
    if (used + (e.def.blockCost ?? 1) <= cap) {
      t.blockedSet.add(e.id);
      e.blockedBy = t.id;
      e.state = 'blocked';
      e.attackCd = 0.3;
      if (e.disguised) revealEnemy(g, e, '被阻挡');
      emit(g, { type: 'block', enemyId: e.id, towerId: t.id });
      return true;
    }
  }
  return false;
}

function releaseBlock(g, e) {
  if (!e.blockedBy) return;
  const t = towerById(g, e.blockedBy);
  if (t) t.blockedSet.delete(e.id);
  e.blockedBy = 0;
}

function moveAlongPath(g, e, dt) {
  if (e.wp >= e.path.length) { leakEnemy(g, e); return; }
  const nw = e.path[e.wp];
  // 进入下一格前尝试阻挡
  if (!e.blockedBy && tryBlock(g, e)) return;
  const w = g.grid.cellToWorld(nw.x, nw.y);
  const sp = enemySpeed(g, e) * CELL;
  const dx = w.x - e.x, dz = w.z - e.z;
  const d = Math.hypot(dx, dz);
  const step = sp * dt;
  if (d <= step || d < 1e-6) {
    e.x = w.x; e.z = w.z;
    e.cell = { x: nw.x, y: nw.y };
    e.wp++;
    onEnterCell(g, e);
    if (e.wp >= e.path.length) { leakEnemy(g, e); return; }
  } else {
    e.x += dx / d * step;
    e.z += dz / d * step;
    e.facing = Math.atan2(dx, dz);
  }
  // 更新剩余路程（用于塔的目标优先级）
  e.remain = (e.path.length - e.wp) + d / CELL;
}

function onEnterCell(g, e) {
  const c = g.grid.at(e.cell.x, e.cell.y);
  // 蠕虫首次经过直通节点时复制一次同伴（复制出的不再复制）
  if (e.type === 'worm' && !e.isCopy && !e.replicated && c === 'N' && !nodeIsolated(g, e.cell.x, e.cell.y)) {
    e.replicated = true;
    const copy = spawnEnemyAt(g, 'worm', e.x, e.z, e.cell, e.path, e.wp, { isCopy: true, hpScale: 0.6 });
    if (copy) {
      logMsg(g, '蠕虫经过直通交换节点，复制出同伴！', 'bad');
      emit(g, { type: 'replicate', x: e.cell.x, y: e.cell.y });
    }
  }
}

function spawnEnemyAt(g, type, x, z, cell, path, wp, opts = {}) {
  const def = ENEMIES[type];
  const e = {
    id: nid(), type, boss: false, def,
    x, z, y: 0, cell: { ...cell },
    path: path.map(p => ({ ...p })), wp, exitKey: null,
    hp: def.hp * (opts.hpScale ?? 1), maxHp: def.hp * (opts.hpScale ?? 1),
    speed: def.speed, baseSpeed: def.speed,
    slowT: 0, slowFactor: 1, rooted: 0, shield: 0,
    revealed: false, disguised: type === 'trojan',
    blockedBy: 0, state: 'march', attackCd: 0, targetTower: 0,
    tauntTarget: 0, forceTarget: 0, enteredNodes: new Set(), replicated: false,
    isCopy: !!opts.isCopy, flying: false, enterT: 0, flash: 0, dead: false,
    remain: 999, repathFlash: 0, animT: g.rng() * 10, hitFlash: 0, scale: 1, facing: 0, attackAnim: 0,
  };
  // 补充到出口的路径
  const r = g.grid.findPath(cell, g.blocked, g.costMods, { forceStart: true });
  if (r) { e.path = [{ ...cell }, ...r.path.slice(1)]; e.wp = 1; e.exitKey = r.exitKey; }
  else { e.path = path.map(p => ({ ...p })); e.wp = wp; }
  g.enemies.push(e);
  emit(g, { type: 'spawn', enemyId: e.id, etype: type, x: cell.x, y: cell.y });
  return e;
}

function updateFlying(g, e, dt) {
  const sp = enemySpeed(g, e) * CELL;
  const dx = e.flyTarget.x - e.x, dz = e.flyTarget.z - e.z;
  const d = Math.hypot(dx, dz);
  const step = sp * dt;
  e.flyingT += dt;
  e.y = 2.6 + Math.sin(e.flyingT * 3) * 0.15;
  if (d <= step) { leakEnemy(g, e); return; }
  e.x += dx / d * step; e.z += dz / d * step;
  e.facing = Math.atan2(dx, dz);
  e.remain = d / CELL;
}

function leakEnemy(g, e) {
  if (e.dead) return;
  e.dead = true; e.leak = true;
  if (g.over) return;
  g.integrity -= e.def.leak;
  g.stats.leaked++;
  const ex = g.grid.exits[e.exitKey] ?? Object.values(g.grid.exits)[0];
  emit(g, { type: 'leak', x: ex.x, y: ex.y, etype: e.type, dmg: e.def.leak });
  logMsg(g, `${e.def.name} 突破进入「${ex.name}」！中枢完整度 -${e.def.leak}`, 'bad');
  if (g.integrity <= 0) {
    g.integrity = 0;
    g.phase = 'lost'; g.over = true; g.won = false;
    logMsg(g, '中枢完整度归零，汐域沦陷。', 'bad');
    emit(g, { type: 'gameOver', won: false });
  }
}

// ---------- 洪泛团冲击节点 ----------
function findSmashTarget(g, e) {
  let best = null, bd = Infinity;
  for (const n of g.grid.nodes) {
    const st = g.nodeState.get(n.key);
    if (!st.isolated) continue;
    const w = g.grid.cellToWorld(n.x, n.y);
    const d = dist(e.x, e.z, w.x, w.z) / CELL;
    if (d <= e.def.smash.searchRadius && d < bd) { bd = d; best = n; }
  }
  return best;
}

function startSmash(g, e, node) {
  // 寻找节点可通行一侧的相邻格
  const cands = [];
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const nx = node.x + dx, ny = node.y + dy;
    if (g.grid.passable(nx, ny, g.blocked)) cands.push({ x: nx, y: ny });
  }
  let bestPath = null;
  for (const c of cands) {
    const p = findPathToCell(g, e.cell, c);
    if (p && (!bestPath || p.length < bestPath.length)) bestPath = p;
  }
  if (!bestPath) return;
  e.state = 'smash';
  e.smashNode = node.key;
  e.path = bestPath;
  e.wp = 1;
  logMsg(g, `洪泛团正冲向被隔离的「${node.name}」！`, 'bad');
  emit(g, { type: 'smashStart', enemyId: e.id, x: node.x, y: node.y });
}

function updateSmash(g, e, dt) {
  const node = g.grid.nodeByKey.get(e.smashNode);
  const st = node ? g.nodeState.get(node.key) : null;
  if (!node || !st || !st.isolated) {
    e.state = 'march'; e.smashNode = null;
    repathEnemy(g, e);
    return;
  }
  const w = g.grid.cellToWorld(node.x, node.y);
  const d = dist(e.x, e.z, w.x, w.z);
  const range = RW(e.def.smash.range);
  if (d > range) {
    if (e.rooted > 0) return;
    moveAlongPath(g, e, dt);
    return;
  }
  // 攻击节点上的塔或隔离器
  e.attackCd -= dt;
  if (e.attackCd <= 0) {
    e.attackCd = e.def.smash.interval;
    e.attackAnim = 0.3;
    if (st.towerId) {
      const t = towerById(g, st.towerId);
      if (t) {
        damageTower(g, t, e.def.smash.dmg, e);
        emit(g, { type: 'enemyAttack', enemyId: e.id, towerId: t.id, x: t.x, y: t.y, heavy: true });
      }
    } else if (st.isolator) {
      st.isolator.hp -= e.def.smash.dmg;
      emit(g, { type: 'isolatorHit', x: node.x, y: node.y });
      if (st.isolator.hp <= 0) {
        logMsg(g, `应急隔离器在「${node.name}」上被冲毁！`, 'bad');
        unisolateNode(g, node, '的隔离器被冲毁');
        e.state = 'march'; e.smashNode = null;
        repathEnemy(g, e);
      }
    }
  }
  if (e.attackAnim > 0) e.attackAnim -= dt;
}

// ---------- Boss ----------
function updateBoss(g, e, dt) {
  const frac = e.hp / e.maxHp;
  if (e.type === 'wangui') {
    e.specialCd -= dt;
    if (e.specialCd <= 0) {
      e.specialCd = 8;
      // 洪峰：冲击最近的隔离节点
      let best = null, bd = Infinity;
      for (const n of g.grid.nodes) {
        const st = g.nodeState.get(n.key);
        if (!st.isolated) continue;
        const w = g.grid.cellToWorld(n.x, n.y);
        const d = dist(e.x, e.z, w.x, w.z);
        if (d < 7 * CELL && d < bd) { bd = d; best = n; }
      }
      if (best) {
        emit(g, { type: 'bossWarn', etype: 'wangui', x: best.x, y: best.y, dur: 1.5, kind: 'floodpeak' });
        logMsg(g, '万傀蓄力「洪峰」，冲击隔离节点！', 'bad');
        const node = best;
        g.effects.push({ kind: 'delayed', t: 1.5, fn: 'wanguiSmash', nodeKey: node.key, x: node.x, y: node.y });
      }
    }
    if (frac < 0.5) {
      e.spawnCd -= dt;
      if (e.spawnCd <= 0) {
        e.spawnCd = 6;
        for (let i = 0; i < 3; i++) {
          const a = g.rng() * TAU;
          spawnEnemyAt(g, 'worm', e.x + Math.cos(a) * CELL, e.z + Math.sin(a) * CELL, e.cell, e.path, e.wp, {});
        }
        logMsg(g, '万傀释放成群蠕虫！', 'bad');
        emit(g, { type: 'bossSummon', enemyId: e.id });
      }
    }
  } else if (e.type === 'shenlou') {
    e.specialCd -= dt;
    if (e.specialCd <= 0) {
      e.specialCd = 9;
      // 伪路由：在前方链路制造黑洞（预警 2s，不封死）
      const cand = pickBlackHoleCell(g, e);
      if (cand) {
        emit(g, { type: 'bossWarn', etype: 'shenlou', x: cand.x, y: cand.y, dur: 2, kind: 'blackhole' });
        logMsg(g, `蜃楼正在编织「伪路由」，前方链路 (${cand.x},${cand.y}) 将出现路由黑洞！`, 'bad');
        g.effects.push({ kind: 'delayed', t: 2, fn: 'blackhole', x: cand.x, y: cand.y });
      }
    }
    if (frac < 0.5) {
      e.spawnCd -= dt;
      if (e.spawnCd <= 0) {
        e.spawnCd = 10;
        // 路由风暴：削弱附近塔护盾
        let n = 0;
        for (const t of g.towers) {
          const tw = g.grid.cellToWorld(t.x, t.y);
          if (dist(e.x, e.z, tw.x, tw.z) <= 5.5 * CELL) {
            t.shield = 0; t.debuffT = 5; n++;
            emit(g, { type: 'debuff', x: t.x, y: t.y });
          }
        }
        logMsg(g, `蜃楼发动「路由风暴」，${n} 座附近的塔护盾被削弱！`, 'bad');
        emit(g, { type: 'bossStorm', enemyId: e.id, x: e.x, z: e.z });
      }
    }
  } else if (e.type === 'zhieying') {
    // 阶段：潜伏 >66%，提权 33-66%，破坏 <33%
    const newPhase = frac > 0.66 ? 1 : frac > 0.33 ? 2 : 3;
    if (newPhase !== e.phase) {
      e.phase = newPhase;
      if (newPhase === 2) {
        e.disguised = false; e.revealed = true;
        logMsg(g, '蛰影完成「提权」：护甲强化，正在释放木马！', 'bad');
        emit(g, { type: 'bossPhase', enemyId: e.id, phase: 2 });
      } else if (newPhase === 3) {
        logMsg(g, '蛰影进入「破坏」阶段：将锁死前方运维环！', 'bad');
        emit(g, { type: 'bossPhase', enemyId: e.id, phase: 3 });
      }
    }
    if (e.phase === 1 && !e.revealed) {
      e.disguised = true; // 潜伏：需检测才能被单体远程选中
    }
    if (e.phase === 2) {
      e.spawnCd -= dt;
      if (e.spawnCd <= 0) {
        e.spawnCd = 5;
        spawnEnemyAt(g, 'trojan', e.x, e.z, e.cell, e.path, e.wp, {});
        emit(g, { type: 'bossSummon', enemyId: e.id });
      }
    }
    if (e.phase === 3) {
      e.specialCd -= dt;
      if (e.specialCd <= 0) {
        e.specialCd = 12;
        const cand = pickLockCells(g, e);
        if (cand) {
          emit(g, { type: 'bossWarn', etype: 'zhieying', cells: cand, dur: 3, kind: 'lock' });
          logMsg(g, '蛰影正在锁死前方一段运维环，道路即将改变！', 'bad');
          g.effects.push({ kind: 'delayed', t: 3, fn: 'lock', cells: cand });
        }
      }
    }
  }
  // Boss 近战：攻击路径旁的塔
  e.attackCd -= dt;
  if (e.attackCd <= 0) {
    const range = RW(e.def.melee?.range ?? 1.9);
    for (const t of g.towers) {
      const tw = g.grid.cellToWorld(t.x, t.y);
      if (dist(e.x, e.z, tw.x, tw.z) <= range) {
        e.attackCd = e.def.melee.interval;
        damageTower(g, t, e.def.melee.dmg, e);
        emit(g, { type: 'enemyAttack', enemyId: e.id, towerId: t.id, x: t.x, y: t.y, heavy: true });
        e.attackAnim = 0.3;
        break;
      }
    }
  }
  if (e.attackAnim > 0) e.attackAnim -= dt;
}

function occupiedCells(g) {
  const occ = new Set();
  for (const e of g.enemies) {
    if (e.dead || e.flying) continue;
    occ.add(e.cell.x + ',' + e.cell.y);
    const nw = e.path[e.wp];
    if (nw) occ.add(nw.x + ',' + nw.y);
  }
  return occ;
}

function pickBlackHoleCell(g, e) {
  // 候选：各入口当前路线上的链路格（非节点、非出入口附近、不占敌人所在格）
  const occ = occupiedCells(g);
  const cands = [];
  for (const [k, r] of Object.entries(g.routes)) {
    if (!r) continue;
    for (let i = 2; i < r.path.length - 2; i++) {
      const p = r.path[i];
      const c = g.grid.at(p.x, p.y);
      if (c !== '#' && c !== '=') continue;
      if (g.blocked.has(p.x + ',' + p.y)) continue;
      if (occ.has(p.x + ',' + p.y)) continue;
      cands.push(p);
    }
  }
  // 打乱后依次尝试，选择不封死的
  for (let i = cands.length - 1; i > 0; i--) {
    const j = Math.floor(g.rng() * (i + 1));
    [cands[i], cands[j]] = [cands[j], cands[i]];
  }
  for (const c of cands.slice(0, 12)) {
    const key = c.x + ',' + c.y;
    const conn = checkConnectivity(g, key);
    if (conn.ok) return c;
  }
  return null;
}

function pickLockCells(g, e) {
  // 蛰影：锁死前方 3 格路线（连续，避开敌人所在格）
  const occ = occupiedCells(g);
  const cands = [];
  for (const [k, route] of Object.entries(g.routes)) {
    if (!route) continue;
    for (let i = 2; i < route.path.length - 4; i++) {
      const cells = [route.path[i], route.path[i + 1], route.path[i + 2]];
      if (cells.every(p => {
        const c = g.grid.at(p.x, p.y);
        return (c === '#' || c === '=') && !g.blocked.has(p.x + ',' + p.y) && !occ.has(p.x + ',' + p.y);
      })) cands.push(cells);
    }
  }
  for (let i = cands.length - 1; i > 0; i--) {
    const j = Math.floor(g.rng() * (i + 1));
    [cands[i], cands[j]] = [cands[j], cands[i]];
  }
  for (const cells of cands.slice(0, 10)) {
    const blocked = new Set(g.blocked);
    for (const c of cells) blocked.add(c.x + ',' + c.y);
    const starts = g.enemies.filter(x => !x.flying && !x.dead).map(x => x.cell);
    const conn = g.grid.connectivity(blocked, g.costMods, starts);
    if (conn.ok) return cells;
  }
  return null;
}

// ---------- 塔更新 ----------
function updateTower(g, t, dt) {
  if (t.dead) return;
  const def = TOWERS[t.type];
  if (t.flash > 0) t.flash -= dt;
  if (t.healFlash > 0) t.healFlash -= dt;
  if (t.attackAnim > 0) t.attackAnim -= dt;
  if (t.encrypted > 0) { t.encrypted -= dt; return; } // 加密：停止攻击/治疗/技能
  if (t.debuffT > 0) t.debuffT -= dt;
  if (t.skillCd > 0) t.skillCd -= dt;
  const w = g.grid.cellToWorld(t.x, t.y);

  if (t.type === 'firewall') {
    // 近战还击被阻挡的敌人
    t.cooldown -= dt;
    if (t.cooldown <= 0) {
      const dmg = t.level === 2 ? def.levels[1].dmg : def.dmg;
      const range = RW(g.grid.at(t.x, t.y) === 'N' ? def.nodeRange : def.range);
      let target = null, bestRemain = Infinity;
      for (const e of g.enemies) {
        if (e.dead || e.flying) continue;
        if (dist(e.x, e.z, w.x, w.z) > range) continue;
        if (e.remain < bestRemain) { bestRemain = e.remain; target = e; }
      }
      if (target) {
        t.cooldown = def.interval;
        damageEnemy(g, target, dmg, { source: 'firewall', towerId: t.id });
        t.attackAnim = 0.25;
        emit(g, { type: 'towerAttack', towerId: t.id, enemyId: target.id, kind: 'melee', x: t.x, y: t.y });
      }
    }
  } else if (t.type === 'interceptor') {
    t.cooldown -= dt;
    if (t.cooldown <= 0) {
      const branched = t.level === 2 && t.branch;
      const bdef = branched ? def.branches[t.branch] : null;
      const dmg = bdef ? bdef.dmg : def.dmg;
      const range = RW(bdef ? bdef.range : def.range);
      const fov = def.fov;
      const pierceMode = !!(bdef && bdef.pierce);
      const targets = [];
      for (const e of g.enemies) {
        if (e.dead) continue;
        // 单体攻击不能主动选中伪装目标；贯穿属于波及攻击，可以命中
        if (!pierceMode && e.disguised && !e.revealed) continue;
        const d = dist(e.x, e.z, w.x, w.z);
        if (d > range) continue;
        const ang = Math.atan2(e.x - w.x, e.z - w.z);
        let diff = Math.abs(((ang - t.facing + Math.PI) % TAU + TAU) % TAU - Math.PI);
        if (diff > fov / 2) continue;
        targets.push({ e, d, remain: e.remain });
      }
      if (targets.length) {
        targets.sort((a, b) => a.remain - b.remain);
        t.cooldown = def.interval;
        t.attackAnim = 0.25;
        if (bdef && bdef.pierce) {
          // 贯穿：朝向上所有敌人
          emit(g, { type: 'towerAttack', towerId: t.id, kind: 'pierce', x: t.x, y: t.y, facing: t.facing, range });
          for (const { e } of targets) {
            damageEnemy(g, e, dmg, { source: 'interceptor', towerId: t.id, aoe: true });
          }
        } else {
          const tgt = targets[0].e;
          g.projectiles.push({
            id: nid(), from: 'tower', towerId: t.id, x: w.x, z: w.z, y: 1.2,
            targetId: tgt.id, targetKind: 'enemy', tx: tgt.x, tz: tgt.z,
            speed: 16 * CELL, dmg, color: 0x4fd8ff, kind: 'bolt',
            slow: bdef && bdef.slow ? bdef.slow : 0, slowDur: bdef && bdef.slowDur ? bdef.slowDur : 0,
          });
          emit(g, { type: 'towerAttack', towerId: t.id, enemyId: tgt.id, kind: 'bolt', x: t.x, y: t.y });
        }
      }
    }
  } else if (t.type === 'sandbox') {
    t.cooldown -= dt;
    // 持续检测
    const range = RW(t.level === 2 ? def.levels[1].range : def.range);
    for (const e of g.enemies) {
      if (e.dead) continue;
      if (dist(e.x, e.z, w.x, w.z) <= range && (e.disguised || (e.boss && e.type === 'zhieying' && e.phase === 1))) {
        revealEnemy(g, e, '沙箱检测');
      }
    }
    if (t.cooldown <= 0) {
      const dmg = t.level === 2 ? def.levels[1].dmg : def.dmg;
      let hit = 0;
      for (const e of g.enemies) {
        if (e.dead || e.flying) continue;
        if (dist(e.x, e.z, w.x, w.z) <= range) {
          damageEnemy(g, e, dmg, { source: 'sandbox', towerId: t.id, aoe: true });
          hit++;
        }
      }
      if (hit) {
        t.cooldown = def.interval;
        t.attackAnim = 0.3;
        emit(g, { type: 'towerAttack', towerId: t.id, kind: 'pulse', x: t.x, y: t.y, range, n: hit });
      }
    }
  } else if (t.type === 'repair') {
    t.cooldown -= dt;
    if (t.cooldown <= 0) {
      t.cooldown = 0.5;
      const heal = (t.level === 2 ? def.levels[1].heal : def.heal) * 0.5;
      const range = RW(t.level === 2 ? def.levels[1].range : def.range);
      let best = null, bestFrac = 1;
      for (const o of g.towers) {
        if (o.id === t.id || o.dead) continue;
        const ow = g.grid.cellToWorld(o.x, o.y);
        if (dist(ow.x, ow.z, w.x, w.z) > range) continue;
        const f = o.hp / o.maxHp;
        if (f < bestFrac) { bestFrac = f; best = o; }
      }
      if (best && bestFrac < 0.999) {
        best.hp = Math.min(best.maxHp, best.hp + heal);
        best.healFlash = 0.3;
        emit(g, { type: 'heal', x: best.x, y: best.y, from: t.id });
      }
    }
  } else if (t.type === 'honeypot') {
    // 毒饵分支：灼烧被诱敌的敌人
    if (t.branch === 'b') {
      t.cooldown -= dt;
      if (t.cooldown <= 0) {
        t.cooldown = 0.5;
        const burn = def.branches.b.burn * 0.5;
        const range = RW(def.taunt);
        for (const e of g.enemies) {
          if (e.dead || e.flying) continue;
          if (e.tauntTarget === t.id && dist(e.x, e.z, w.x, w.z) <= range) {
            damageEnemy(g, e, burn, { source: 'honeypot', towerId: t.id, dot: true });
          }
        }
      }
    }
  }
}

// ---------- 伤害 ----------
export function damageEnemy(g, e, dmg, opts = {}) {
  if (e.dead) return;
  let d = dmg;
  if (e.boss && e.type === 'zhieying' && e.phase === 2) d *= 0.5; // 提权护甲
  if (e.shield > 0) {
    const absorbed = Math.min(e.shield, d);
    e.shield -= absorbed; d -= absorbed;
    emit(g, { type: 'shieldHitEnemy', enemyId: e.id });
  }
  e.hp -= d;
  e.hitFlash = 0.18;
  if (opts.dot) emit(g, { type: 'burn', enemyId: e.id, x: e.x, z: e.z });
  const t = opts.towerId ? towerById(g, opts.towerId) : null;
  if (t) { t.dmgDealt += d; }
  emit(g, { type: 'enemyHit', enemyId: e.id, dmg: d, x: e.x, z: e.z });
  if (e.hp <= 0) killEnemy(g, e, opts);
}

function killEnemy(g, e, opts = {}) {
  if (e.dead) return;
  e.dead = true;
  g.stats.kills++;
  g.compute += e.def.bounty;
  g.stats.computeEarned += e.def.bounty;
  if (e.def.intelBounty) { g.intel += e.def.intelBounty; g.stats.intelEarned += e.def.intelBounty; }
  if (e.type === 'packer') { g.intel += 8; g.stats.intelEarned += 8; }
  const t = opts.towerId ? towerById(g, opts.towerId) : null;
  if (t) t.kills++;
  emit(g, { type: 'enemyDeath', enemyId: e.id, etype: e.type, x: e.x, z: e.z, boss: e.boss });
  // 木马：未显形时被范围攻击消灭 → 释放载荷
  if (e.type === 'trojan' && e.disguised && opts.aoe) {
    emit(g, { type: 'payload', x: e.x, z: e.z, r: e.def.payload.radius });
    logMsg(g, '伪装的木马被击毁，释放载荷！', 'bad');
    for (const tw of g.towers) {
      const w = g.grid.cellToWorld(tw.x, tw.y);
      if (dist(w.x, w.z, e.x, e.z) <= RW(e.def.payload.radius)) {
        damageTower(g, tw, e.def.payload.dmg, e);
      }
    }
  }
  if (e.blockedBy) releaseBlock(g, e);
  if (e.boss) {
    g.bossRef = null;
    logMsg(g, `${e.def.name} 已被摧毁！`, 'good');
    emit(g, { type: 'bossDeath', etype: e.type });
  }
}

// ---------- 投射物 ----------
function updateProjectiles(g, dt) {
  for (const p of g.projectiles) {
    if (p.done) continue;
    let tx = p.tx, tz = p.tz;
    if (p.targetKind === 'enemy') {
      const e = g.enemies.find(x => x.id === p.targetId);
      if (e && !e.dead) { tx = e.x; tz = e.z; p.tx = tx; p.tz = tz; }
      else if (e && e.dead) { p.done = true; continue; }
    } else if (p.targetKind === 'tower') {
      const t = towerById(g, p.targetId);
      if (t && !t.dead) { const w = g.grid.cellToWorld(t.x, t.y); tx = w.x; tz = w.z; p.tx = tx; p.tz = tz; }
      else { p.done = true; continue; }
    }
    const dx = tx - p.x, dz = tz - p.z;
    const d = Math.hypot(dx, dz);
    const step = p.speed * dt;
    p.y = p.y ?? 1;
    if (d <= step + 0.15) {
      p.done = true;
      if (p.from === 'tower') {
        const e = g.enemies.find(x => x.id === p.targetId);
        if (e && !e.dead) {
          damageEnemy(g, e, p.dmg, { source: 'projectile', towerId: p.towerId });
          if (p.slow) { e.slowT = Math.max(e.slowT, p.slowDur); e.slowFactor = Math.min(e.slowFactor || 1, 1 - p.slow); }
          emit(g, { type: 'projectileHit', x: tx, z: tz, kind: p.kind, color: p.color });
        }
      } else {
        const t = towerById(g, p.targetId);
        if (t && !t.dead) {
          damageTower(g, t, p.dmg, null);
          if (p.encrypt && t.type !== 'honeypot') { t.encrypted = Math.max(t.encrypted, p.encrypt); emit(g, { type: 'encrypt', x: t.x, y: t.y }); }
          else if (p.encrypt && t.type === 'honeypot') { emit(g, { type: 'encryptBlocked', x: t.x, y: t.y }); }
          emit(g, { type: 'projectileHit', x: tx, z: tz, kind: p.kind, color: p.color });
        }
      }
    } else {
      p.x += dx / d * step; p.z += dz / d * step;
    }
  }
  g.projectiles = g.projectiles.filter(p => !p.done);
}

// ---------- 延迟效果（Boss 预警后生效） ----------
function updateEffects(g, dt) {
  for (const fx of g.effects) {
    if (fx.kind !== 'delayed') continue;
    fx.t -= dt;
    if (fx.t > 0) continue;
    fx.done = true;
    if (fx.fn === 'wanguiSmash') {
      const node = g.grid.nodeByKey.get(fx.nodeKey);
      const st = node ? g.nodeState.get(node.key) : null;
      if (node && st && st.isolated) {
        emit(g, { type: 'floodpeak', x: node.x, y: node.y });
        if (st.towerId) {
          const t = towerById(g, st.towerId);
          if (t) damageTower(g, t, 130, null);
        }
        if (st.isolator) {
          st.isolator.hp -= 200;
          if (st.isolator.hp <= 0) unisolateNode(g, node, '的隔离器被洪峰冲毁');
        }
        logMsg(g, `万傀的「洪峰」冲击了「${node.name}」！`, 'bad');
      }
    } else if (fx.fn === 'blackhole') {
      const key = fx.x + ',' + fx.y;
      const conn = checkConnectivity(g, key);
      if (conn.ok && !g.blocked.has(key)) {
        g.blocked.add(key);
        g.blackholes = g.blackholes || new Map();
        g.blackholes.set(key, g.time + 6);
        emit(g, { type: 'blackhole', x: fx.x, y: fx.y, dur: 6 });
        logMsg(g, `路由黑洞出现在 (${fx.x},${fx.y})，通行被截断 6 秒！`, 'bad');
        recomputeRoutes(g);
      }
    } else if (fx.fn === 'lock') {
      const blocked = new Set(g.blocked);
      for (const c of fx.cells) blocked.add(c.x + ',' + c.y);
      const starts = g.enemies.filter(x => !x.flying && !x.dead).map(x => x.cell);
      const conn = g.grid.connectivity(blocked, g.costMods, starts);
      if (conn.ok) {
        for (const c of fx.cells) {
          const key = c.x + ',' + c.y;
          g.blocked.add(key);
          g.locks = g.locks || new Map();
          g.locks.set(key, g.time + 10);
        }
        emit(g, { type: 'lock', cells: fx.cells, dur: 10 });
        logMsg(g, '蛰影锁死了一段运维环，道路改变！', 'bad');
        recomputeRoutes(g);
      }
    }
  }
  g.effects = g.effects.filter(fx => !fx.done);
  // 黑洞/锁定到期
  const expire = (map) => {
    if (!map) return false;
    let changed = false;
    for (const [k, until] of [...map]) {
      if (g.time >= until) { map.delete(k); g.blocked.delete(k); changed = true; }
    }
    return changed;
  };
  if (expire(g.blackholes) | expire(g.locks)) {
    logMsg(g, '临时路由限制解除，道路恢复。', 'info');
    recomputeRoutes(g);
  }
  // 协议降级到期
  let slowChanged = false;
  for (const [k, until] of [...g.slowCells]) {
    if (g.time >= until) { g.slowCells.delete(k); g.costMods.delete(k); slowChanged = true; }
  }
  if (slowChanged) { logMsg(g, '协议降级效果结束，链路恢复原协议。', 'info'); recomputeRoutes(g); }
  // 隔离器到期
  for (const n of g.grid.nodes) {
    const st = g.nodeState.get(n.key);
    if (st.isolated && st.isolator && g.time >= st.isolator.until) {
      unisolateNode(g, n, '的应急隔离器失效');
    }
  }
}

// ---------- 资源持续增长 ----------
function updateResources(g, dt) {
  g.compute += 2.5 * dt;
  g.stats.computeEarned += 2.5 * dt;
  // 守住隔离节点持续获得情报
  let holding = 0;
  for (const n of g.grid.nodes) {
    const st = g.nodeState.get(n.key);
    if (!st.isolated) continue;
    const w = g.grid.cellToWorld(n.x, n.y);
    const near = g.enemies.some(e => !e.dead && !e.flying && dist(e.x, e.z, w.x, w.z) < 5 * CELL);
    if (near) {
      holding++;
      if (!st.intelNoted) {
        st.intelNoted = true;
        logMsg(g, `交战中守住隔离节点「${n.name}」，情报持续获取中。`, 'good');
      }
    }
  }
  if (holding > 0) {
    g.intel += 0.5 * holding * dt;
    g.stats.intelEarned += 0.5 * holding * dt;
  }
}

// ---------- 主步进 ----------
export function stepGame(g, dt) {
  if (g.over || g.paused) return;
  g.time += dt;
  updateWaves(g, dt);
  updateResources(g, dt);
  for (const e of [...g.enemies]) { if (g.over) break; updateEnemy(g, e, dt); }
  for (const t of [...g.towers]) updateTower(g, t, dt);
  updateProjectiles(g, dt);
  updateEffects(g, dt);
  // 清理死亡敌人
  g.enemies = g.enemies.filter(e => !e.dead);
  // 更新 remain（用于目标选择）
  for (const e of g.enemies) {
    if (e.flying) continue;
    if (!e.remain) e.remain = e.path.length - e.wp;
  }
}

// ---------- 演示/调试辅助 ----------
export function debugSpawn(g, type, entranceKey, opts = {}) {
  const e = spawnEnemy(g, type, entranceKey, opts);
  if (e && opts.progress) {
    // 沿路径推进到指定比例
    const total = e.path.length - 1;
    const target = Math.floor(total * opts.progress);
    for (let i = 1; i <= target && i < e.path.length; i++) {
      const w = g.grid.cellToWorld(e.path[i].x, e.path[i].y);
      e.x = w.x; e.z = w.z; e.cell = { ...e.path[i] }; e.wp = i + 1;
    }
  }
  return e;
}

export function debugPlaceTower(g, type, x, y, opts = {}) {
  const saved = { compute: g.compute, intel: g.intel };
  g.compute = 9999; g.intel = 9999;
  const r = deployTower(g, type, x, y, opts.facing ?? 0);
  g.compute = saved.compute; g.intel = saved.intel;
  if (r.ok && opts.level === 2) {
    const saved2 = { compute: g.compute, intel: g.intel };
    g.compute = 9999; g.intel = 9999;
    upgradeTower(g, r.tower.id, opts.branch ?? 'a');
    g.compute = saved2.compute; g.intel = saved2.intel;
  }
  if (r.ok && opts.hpFrac) r.tower.hp = r.tower.maxHp * opts.hpFrac;
  return r;
}
