// ============ 数据定义：地图 / 塔 / 敌人 / 道具 / 波次 / 文案 ============

// ---------- 地图构建器 ----------
// 图例: '#' 障碍  '.' 链路  'o' 旧链路  'N' 交换节点  'P' 设备平台  A/B/C 入口  X/Y 出口
export function buildMap(W, H, fn) {
  const g = [];
  for (let z = 0; z < H; z++) { g.push(new Array(W).fill('#')); }
  const api = {
    W, H, g,
    set(x, z, c) { if (x >= 0 && x < W && z >= 0 && z < H) g[z][x] = c; },
    link(x, z) { api.set(x, z, '.'); },
    old(x, z) { api.set(x, z, 'o'); },
    node(x, z) { api.set(x, z, 'N'); },
    plat(x, z) { api.set(x, z, 'P'); },
    ent(ch, x, z) { api.set(x, z, ch); },
    exit(ch, x, z) { api.set(x, z, ch); },
    hline(z, x0, x1, c = '.') { for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) api.set(x, z, c); },
    vline(x, z0, z1, c = '.') { for (let z = Math.min(z0, z1); z <= Math.max(z0, z1); z++) api.set(x, z, c); },
    rect(x0, z0, x1, z1, c = '.') { for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) api.set(x, z, c); },
  };
  fn(api);
  return { W, H, g };
}

// ---------- 三张地图 ----------
function map1() { // 分段内网 · 企业网 · 14 波
  return buildMap(24, 16, m => {
    m.vline(1, 0, 10, '.');                            // 西边界通道
    m.vline(22, 0, 2, '.');
    m.hline(2, 0, 23, '.');                            // DMZ 互联
    m.vline(3, 2, 10, '.');                            // DMZ 南下
    m.vline(21, 2, 10, 'o');                           // 旧专线绕行（旧链路）
    m.hline(8, 1, 22, '.'); for (let x = 10; x <= 13; x++) m.old(x, 8); // 旧链路连接办公/业务
    m.hline(9, 1, 11, '.');                            // 办公下行
    m.hline(10, 0, 23, '.');                           // 汇流横路
    m.vline(2, 10, 14, '.');                           // 核心通道
    m.vline(0, 10, 14, '.'); m.vline(23, 10, 14, '.'); m.hline(14, 0, 23, '.'); // 两侧外环 + 灾备环
    m.hline(12, 0, 4, 'o'); m.vline(4, 12, 13, 'o');   // 旧系统网段
    m.rect(4, 4, 11, 7, '.');                          // 办公网段
    m.rect(14, 4, 20, 7, '.');                         // 业务网段
    // 节点（在所有廊道之后设置）
    m.node(1, 8); m.node(4, 2); m.node(19, 2); m.node(2, 12);
    // 设施
    m.set(5, 4, '#'); m.set(8, 7, '#'); m.set(16, 4, '#'); m.set(18, 7, '#');
    m.plat(5, 5); m.plat(8, 6); m.plat(10, 5);
    m.plat(15, 5); m.plat(18, 6); m.plat(20, 5);
    m.plat(5, 11); m.plat(10, 11); m.plat(16, 11); m.plat(19, 11);
    m.plat(5, 13); m.plat(21, 13); m.plat(12, 4); m.plat(12, 6);
    m.ent('A', 1, 0); m.ent('B', 22, 0); m.exit('X', 2, 15);
  });
}
function map2() { // 骨干流域 · 跨网骨干/双活数据中心 · 15 波
  return buildMap(24, 16, m => {
    m.vline(2, 0, 2, '.'); m.vline(12, 0, 2, '.'); m.vline(21, 0, 2, '.');
    m.hline(2, 0, 23, '.');                            // 北部汇聚
    m.vline(3, 2, 14, '.'); m.node(3, 5);              // 专线隧道（穿公网流）
    m.vline(14, 2, 10, 'o'); m.node(14, 5);            // 旧专线（穿公网流, 旧链路）
    // 公网流横贯战场 z7..z8 仅两处跨越点
    m.rect(0, 7, 23, 8, '#'); m.set(3, 7, '.'); m.set(3, 8, '.'); m.old(14, 7); m.old(14, 8);
    m.hline(10, 0, 23, '.');                           // 南部汇聚
    m.vline(12, 10, 14, '.'); m.node(12, 10);          // 汇聚节点 H → 数据中心 X
    m.vline(21, 10, 14, '.');                          // → 数据中心 Y
    m.hline(14, 0, 23, '.');                           // 南部灾备环
    m.rect(5, 3, 10, 6, '.'); m.rect(16, 3, 20, 6, '.'); // 北区网段
    m.rect(5, 11, 10, 13, '.'); m.rect(15, 11, 20, 13, '.'); // 南区网段
    m.set(7, 4, '#'); m.set(18, 5, '#'); m.set(7, 12, '#'); m.set(18, 12, '#');
    m.plat(6, 4); m.plat(9, 5); m.plat(17, 4); m.plat(19, 6);
    m.plat(6, 12); m.plat(9, 12); m.plat(16, 12); m.plat(19, 12);
    m.plat(0, 5); m.plat(23, 5); m.plat(0, 12); m.plat(23, 12);
    m.ent('A', 2, 0); m.ent('C', 12, 0); m.ent('B', 21, 0);
    m.exit('X', 12, 15); m.exit('Y', 21, 15);
  });
}
function map3() { // 气隙深层 · 工控网 · 16 波
  return buildMap(24, 16, m => {
    m.vline(3, 0, 2, '.'); m.vline(12, 0, 2, '.'); m.vline(20, 0, 2, '.');
    m.hline(2, 0, 23, '.');                            // 北部运维环
    m.vline(4, 0, 14, '.');                            // 西侧狭窄通道
    m.vline(19, 0, 14, '.');                           // 东侧狭窄通道
    m.hline(13, 0, 23, '.');                           // 南部运维环
    m.rect(8, 4, 15, 10, '#');                         // 中央气隙
    m.hline(9, 0, 7, '.'); m.hline(9, 16, 23, '.');    // 气隙旁联络
    m.hline(11, 0, 7, '.'); m.hline(11, 16, 23, '.');
    m.vline(8, 13, 14, '.'); m.vline(15, 13, 14, '.');
    m.hline(14, 5, 10, 'o'); m.hline(14, 13, 17, 'o'); // 老工控总线支路
    m.rect(0, 4, 2, 6, '.'); m.rect(21, 4, 23, 6, '.'); // 外围运维段
    m.rect(0, 11, 2, 12, '.'); m.rect(21, 11, 23, 12, '.');
    m.node(4, 4); m.node(4, 9); m.node(19, 4); m.node(19, 9); // 运维环节点
    m.plat(1, 5); m.plat(22, 5); m.plat(1, 11); m.plat(22, 11);
    m.plat(6, 9); m.plat(17, 9); m.plat(6, 11); m.plat(17, 11);
    m.plat(6, 1); m.plat(17, 1); m.plat(11, 14);
    m.ent('A', 3, 0); m.ent('B', 12, 0); m.ent('C', 20, 0);
    m.exit('X', 8, 15); m.exit('Y', 15, 15);
  });
}

export const MAPS = [
  {
    id: 'map1', name: '分段内网', sub: 'ENTERPRISE INTRANET · 企业网', waves: 14,
    desc: '门户网站与邮件网关接入 DMZ，南端是核心数据库。办公网段与业务网段经 DMZ 互联和一段旧链路相连，外围旧系统网段与灾备环也能绕到核心。',
    art: '🏢', accent: '#35e0ff',
    entrances: { A: { name: '门户网站', x: 1, z: 0, color: 0x35e0ff }, B: { name: '邮件网关', x: 22, z: 0, color: 0xff6ad5 } },
    exits: { X: { name: '核心数据库', x: 2, z: 15 } },
    build: map1,
    boss: 'boss1',
  },
  {
    id: 'map2', name: '骨干流域', sub: 'BACKBONE · 跨网骨干 / 双活数据中心', waves: 15,
    desc: '互联网、分支专线与云端互联通向互为备份的数据中心 X、Y。公网流横贯战场，专线隧道与旧专线是仅有的两个跨越点；C、B 平时经旧专线汇流。',
    art: '🌐', accent: '#b98bff',
    entrances: { A: { name: '互联网', x: 2, z: 0, color: 0x35e0ff }, C: { name: '分支专线', x: 12, z: 0, color: 0xffc857 }, B: { name: '云端互联', x: 21, z: 0, color: 0xff6ad5 } },
    exits: { X: { name: '数据中心 X', x: 12, z: 15 }, Y: { name: '数据中心 Y', x: 21, z: 15 } },
    build: map2,
    boss: 'boss2',
  },
  {
    id: 'map3', name: '气隙深层', sub: 'ICS AIR-GAP · 工控网络', waves: 16,
    desc: '运维跳板机、办公网下行与供应商远程维护围绕中央气隙接入，出口是过程控制核心 X 与安全联锁核心 Y。运维环绕过气隙连通南北，老工控总线是较慢的支路。',
    art: '🏭', accent: '#4dffa6',
    entrances: { A: { name: '运维跳板机', x: 3, z: 0, color: 0x35e0ff }, B: { name: '办公网下行', x: 12, z: 0, color: 0xffc857 }, C: { name: '供应商远程维护', x: 20, z: 0, color: 0xff6ad5 } },
    exits: { X: { name: '过程控制核心', x: 8, z: 15 }, Y: { name: '安全联锁核心', x: 15, z: 15 } },
    build: map3,
    boss: 'boss3',
  },
];

// ---------- 塔 ----------
export const TOWERS = {
  firewall: {
    id: 'firewall', name: '防火墙', icon: '🧱', cls: '阻挡', kind: 'block',
    cost: { power: 60 }, nodeCost: { power: 40, intel: 15 },
    hp: 300, desc: '承受近战攻击。链路上拦住有限数量的敌人并还击；部署在节点上会隔离该节点，并拦截相邻链路上的敌人。',
    link: { capacity: 3, dmg: 15, rate: 0.8, range: 0 },
    node: { dmg: 10, rate: 1.0, interceptRange: 1 },
    up: { hp: 520, link: { capacity: 5, dmg: 20, rate: 0.8 }, node: { dmg: 16, rate: 0.9 } },
    upCost: { power: 50 },
  },
  honeypot: {
    id: 'honeypot', name: '蜜罐', icon: '🍯', cls: '诱敌阻挡', kind: 'honey',
    cost: { power: 45 }, linkOnly: true,
    hp: 160, desc: '以伪造应答吸引附近会攻击塔的地面敌人，替其他塔承担攻击。耐久较低但不会被加密。技能「诱捕」困住被诱来的敌人。',
    attract: 3.5, skill: { id: 'trap', name: '诱捕', cd: 18, dur: 4 },
    upCost: { power: 40, intel: 8 },
    branches: [
      { id: 'trap+', name: '强化诱捕', desc: '诱捕时长 4s→7s，冷却 18s→14s', fx: { skillDur: 7, skillCd: 14 } },
      { id: 'tank', name: '坚固诱饵', desc: '生命 160→430，吸引范围 3.5→4.5', fx: { hp: 430, attract: 4.5 } },
    ],
  },
  gateway: {
    id: 'gateway', name: '网闸', icon: '🚪', cls: '隔离', kind: 'gate',
    cost: { intel: 20 }, nodeOnly: true,
    hp: 260, desc: '低成本隔离节点，耐久较高，不攻击。用途是控制道路；仍会被敌人攻击摧毁，摧毁后旁路直通。',
    up: { hp: 480 }, upCost: { intel: 12 },
  },
  interceptor: {
    id: 'interceptor', name: '拦截器', icon: '🎯', cls: '远程', kind: 'ranged',
    cost: { power: 80 }, platform: true, facing: true,
    hp: 200, desc: '在朝向决定的攻击区域内远程单体攻击，地面与飞行敌人都能打。2 级两个分支二选一：贯穿攻击 / 压制减速。',
    range: 5.2, arc: 120, dmg: 30, rate: 0.7, canHitAir: true,
    upCost: { power: 60, intel: 8 },
    branches: [
      { id: 'pierce', name: '贯穿攻击', desc: '弹道贯穿路径上最多 3 个敌人', fx: { pierce: 3, dmg: 20 } },
      { id: 'slow', name: '压制减速', desc: '命中减速 35% 持续 2.5s，伤害 26', fx: { slow: 0.35, slowDur: 2.5, dmg: 26 } },
    ],
  },
  sandbox: {
    id: 'sandbox', name: '沙箱', icon: '📦', cls: '检测 / 范围', kind: 'aoe',
    cost: { power: 70 }, platform: true,
    hp: 220, desc: '检测范围内伪装或潜伏的目标使其显形，并对地面敌人进行范围攻击，适合处理汇聚的流量。',
    detect: 3.0, range: 2.8, dmg: 18, rate: 1.2,
    up: { detect: 3.6, range: 3.2, dmg: 24, rate: 1.1 }, upCost: { power: 55 },
  },
  fixer: {
    id: 'fixer', name: '修复进程', icon: '➕', cls: '修复支援', kind: 'heal',
    cost: { power: 75 }, platform: true,
    hp: 240, desc: '不攻击敌人，持续恢复范围内其他受损塔的生命。技能「冗余切换」为附近友塔提供护盾并解除加密。',
    heal: 10, rate: 1.0, range: 3.5,
    skill: { id: 'failover', name: '冗余切换', cd: 25, shield: 120, range: 4 },
    up: { heal: 18, range: 4.2, hp: 340 }, upCost: { power: 60 },
  },
};
export const TOWER_ORDER = ['firewall', 'honeypot', 'gateway', 'interceptor', 'sandbox', 'fixer'];
export const TOWER_GROUPS = [
  { name: '阻挡 / 隔离', ids: ['firewall', 'honeypot', 'gateway'] },
  { name: '远程 / 检测 / 修复', ids: ['interceptor', 'sandbox', 'fixer'] },
];

// ---------- 敌人 ----------
export const ENEMIES = {
  worm: {
    id: 'worm', name: '蠕虫', icon: '🪱', hp: 60, speed: 1.6, dmg: 5, reward: 8, intel: 0,
    blockCost: 1, melee: { dmg: 8, rate: 1.0 },
    desc: '被阻挡时持续攻击挡住它的塔；首次经过直通的交换节点时复制出同伴（复制品不再复制）。',
  },
  flood: {
    id: 'flood', name: '洪泛团', icon: '🫧', hp: 230, speed: 0.85, dmg: 12, reward: 20, intel: 2,
    blockCost: 4, nodeHit: { dmg: 60, rate: 1.5 },
    desc: '占用较多阻挡容量。会离开路线向附近被隔离节点的可通行一侧移动，重击节点上的塔或隔离器；打通后沿重新开放的道路前进。',
  },
  trojan: {
    id: 'trojan', name: '木马', icon: '🐴', hp: 95, speed: 1.8, dmg: 8, reward: 12, intel: 1,
    blockCost: 1, stealth: true, payload: { dmg: 40, range: 2 },
    desc: '伪装成正常封装数据包，显形前不能被远程单体攻击主动选中；沙箱检测、旧链路和阻挡会使其显形。未显形被波及消灭时释放载荷，伤害附近的塔。',
  },
  ransom: {
    id: 'ransom', name: '勒索者', icon: '🔒', hp: 150, speed: 1.25, dmg: 10, reward: 16, intel: 2,
    blockCost: 1, ranged: { dmg: 12, rate: 2.0, range: 4 }, encrypt: 5,
    desc: '边移动边从远处攻击射程内的塔（包括平台上的塔），造成伤害并施加加密；优先攻击射程内的蜜罐。',
  },
  hotspot: {
    id: 'hotspot', name: '伪热点', icon: '🛸', hp: 70, speed: 2.3, dmg: 8, reward: 10, intel: 0,
    blockCost: 0, flying: true, airOnly: true,
    desc: '沿无线层从入口直飞出口，不受地面道路和阻挡影响，只能被拦截器攻击。',
  },
  sheller: {
    id: 'sheller', name: '加壳器', icon: '🛡️', hp: 130, speed: 1.15, dmg: 6, reward: 14, intel: 2,
    blockCost: 1, aura: { range: 3, shield: 60 },
    desc: '为附近同伴提供可被打破的护盾，保护成群敌人推进。',
  },
};
export const ENEMY_ORDER = ['worm', 'flood', 'trojan', 'ransom', 'hotspot', 'sheller'];

// ---------- Boss ----------
export const BOSSES = {
  boss1: {
    id: 'boss1', name: '万傀', icon: '👺', hp: 2600, speed: 0.55, dmg: 40, reward: 200, intel: 10,
    blockCost: 6, melee: { dmg: 30, rate: 1.2 }, boss: true,
    desc: '僵尸网络的群体控制核心。「洪峰」冲击被隔离节点，重创塔并冲毁隔离器；生命降低后释放成群蠕虫。',
    skill: { id: 'floodPeak', name: '洪峰', cd: 9 },
    summon: { type: 'worm', n: 4, at: [0.66, 0.33] },
  },
  boss2: {
    id: 'boss2', name: '蜃楼', icon: '🌫️', hp: 3000, speed: 0.6, dmg: 40, reward: 200, intel: 10,
    blockCost: 6, boss: true,
    desc: '路由欺骗的化身。「伪路由」在前方链路制造临时路由黑洞，截断通行迫使各入口改道；生命降低后发动「路由风暴」削弱附近塔的护盾。',
    skill: { id: 'blackhole', name: '伪路由', cd: 12, dur: 6 },
    storm: { at: 0.5, shieldFactor: 0.4, name: '路由风暴' },
  },
  boss3: {
    id: 'boss3', name: '蛰影', icon: '🕷️', hp: 3400, speed: 0.7, dmg: 40, reward: 250, intel: 12,
    blockCost: 6, boss: true, stealth: true,
    desc: '攻击组织「蛰影」的核心威胁，按「潜伏—提权—破坏」切换阶段：潜伏时需检测才能被远程单体选中；提权后强化护甲并放出木马；破坏阶段锁死前方一段运维环，改变道路。',
    phases: [
      { at: 1.0, name: '潜伏', stealth: true },
      { at: 0.66, name: '提权', armor: 0.45, summon: { type: 'trojan', n: 3, cd: 7 } },
      { at: 0.33, name: '破坏', lock: { dur: 8, cd: 12 } },
    ],
  },
};

// ---------- 道具 ----------
export const ITEMS = {
  isolator: {
    id: 'isolator', name: '应急隔离器', icon: '⛔', cost: { intel: 10 }, cd: 30,
    target: 'node', desc: '临时隔离一个直通节点，有耐久和有效期，会被敌人冲毁，不产生情报。',
    hp: 150, dur: 12,
  },
  downgrade: {
    id: 'downgrade', name: '协议降级', icon: '📉', cost: { intel: 12 }, cd: 35,
    target: 'area', range: 2, dur: 10,
    desc: '让一片链路暂时使用旧协议，产生旧链路的减速与显形效果，敌人的路线随通行速度变化重新选择。',
  },
  restore: {
    id: 'restore', name: '备份还原', icon: '💾', cost: { power: 30 }, cd: 25,
    target: 'tower', heal: 0.4,
    desc: '恢复一座塔 40% 生命并解除其加密状态。',
  },
};
export const ITEM_ORDER = ['isolator', 'downgrade', 'restore'];

// ---------- 波次 ----------
// g: { e:'A', t:'worm', n:5, gap:1.1, delay:0 }
function W(...groups) { return groups; }
export const WAVES = {
  map1: [
    W({ e: 'A', t: 'worm', n: 5, gap: 1.4 }),
    W({ e: 'A', t: 'worm', n: 5, gap: 1.2 }, { e: 'B', t: 'worm', n: 4, gap: 1.4, delay: 2 }),
    W({ e: 'A', t: 'trojan', n: 3, gap: 1.6 }, { e: 'B', t: 'worm', n: 6, gap: 1.0 }),
    W({ e: 'B', t: 'flood', n: 2, gap: 3 }, { e: 'A', t: 'worm', n: 6, gap: 1.0 }),
    W({ e: 'A', t: 'ransom', n: 2, gap: 3 }, { e: 'B', t: 'trojan', n: 4, gap: 1.4 }),
    W({ e: 'A', t: 'hotspot', n: 3, gap: 2 }, { e: 'B', t: 'worm', n: 6, gap: 1.0 }),
    W({ e: 'B', t: 'sheller', n: 2, gap: 4 }, { e: 'A', t: 'flood', n: 2, gap: 3 }, { e: 'B', t: 'worm', n: 5, gap: 1.1 }),
    W({ e: 'A', t: 'worm', n: 8, gap: 0.8 }, { e: 'B', t: 'ransom', n: 2, gap: 3 }, { e: 'A', t: 'trojan', n: 3, gap: 1.4 }),
    W({ e: 'B', t: 'flood', n: 3, gap: 2.5 }, { e: 'A', t: 'hotspot', n: 4, gap: 1.6 }),
    W({ e: 'A', t: 'sheller', n: 2, gap: 4 }, { e: 'B', t: 'worm', n: 8, gap: 0.8 }, { e: 'A', t: 'ransom', n: 2, gap: 3 }),
    W({ e: 'A', t: 'flood', n: 2, gap: 3 }, { e: 'B', t: 'trojan', n: 5, gap: 1.2 }, { e: 'A', t: 'worm', n: 6, gap: 0.9 }),
    W({ e: 'B', t: 'hotspot', n: 5, gap: 1.4 }, { e: 'A', t: 'sheller', n: 2, gap: 4 }, { e: 'B', t: 'ransom', n: 3, gap: 2.5 }),
    W({ e: 'A', t: 'worm', n: 10, gap: 0.6 }, { e: 'B', t: 'flood', n: 3, gap: 2.2 }, { e: 'A', t: 'trojan', n: 4, gap: 1.2 }),
    W({ e: 'A', t: 'boss1', n: 1, gap: 1 }, { e: 'B', t: 'worm', n: 8, gap: 0.8, delay: 4 }, { e: 'A', t: 'ransom', n: 2, gap: 3, delay: 8 }),
  ],
  map2: [
    W({ e: 'A', t: 'worm', n: 5, gap: 1.3 }),
    W({ e: 'C', t: 'worm', n: 4, gap: 1.3 }, { e: 'B', t: 'worm', n: 4, gap: 1.3, delay: 2 }),
    W({ e: 'A', t: 'trojan', n: 3, gap: 1.5 }, { e: 'C', t: 'worm', n: 5, gap: 1.1 }),
    W({ e: 'B', t: 'flood', n: 2, gap: 3 }, { e: 'A', t: 'worm', n: 6, gap: 1.0 }),
    W({ e: 'C', t: 'ransom', n: 2, gap: 3 }, { e: 'B', t: 'trojan', n: 4, gap: 1.3 }),
    W({ e: 'A', t: 'hotspot', n: 3, gap: 2 }, { e: 'C', t: 'worm', n: 6, gap: 1.0 }),
    W({ e: 'B', t: 'sheller', n: 2, gap: 4 }, { e: 'C', t: 'flood', n: 2, gap: 3 }, { e: 'A', t: 'worm', n: 5, gap: 1.0 }),
    // 洪峰：三个入口同时大量出兵
    W({ e: 'A', t: 'worm', n: 8, gap: 0.6 }, { e: 'B', t: 'flood', n: 3, gap: 2.4 }, { e: 'C', t: 'worm', n: 8, gap: 0.6, delay: 1 }, { e: 'B', t: 'trojan', n: 4, gap: 1.2, delay: 3 }),
    W({ e: 'C', t: 'ransom', n: 2, gap: 3 }, { e: 'A', t: 'flood', n: 2, gap: 3 }, { e: 'B', t: 'hotspot', n: 3, gap: 1.8 }),
    W({ e: 'B', t: 'worm', n: 8, gap: 0.7 }, { e: 'C', t: 'sheller', n: 2, gap: 4 }, { e: 'A', t: 'trojan', n: 4, gap: 1.2 }),
    W({ e: 'A', t: 'hotspot', n: 4, gap: 1.5 }, { e: 'B', t: 'ransom', n: 2, gap: 3 }, { e: 'C', t: 'flood', n: 2, gap: 3 }),
    W({ e: 'C', t: 'worm', n: 9, gap: 0.6 }, { e: 'A', t: 'sheller', n: 2, gap: 4 }, { e: 'B', t: 'trojan', n: 5, gap: 1.1 }),
    W({ e: 'A', t: 'flood', n: 3, gap: 2.4 }, { e: 'B', t: 'worm', n: 7, gap: 0.8 }, { e: 'C', t: 'ransom', n: 2, gap: 3 }),
    W({ e: 'B', t: 'hotspot', n: 5, gap: 1.3 }, { e: 'A', t: 'worm', n: 8, gap: 0.7 }, { e: 'C', t: 'sheller', n: 2, gap: 4 }),
    W({ e: 'A', t: 'boss2', n: 1, gap: 1 }, { e: 'C', t: 'flood', n: 3, gap: 2.2, delay: 4 }, { e: 'B', t: 'worm', n: 8, gap: 0.8, delay: 6 }),
  ],
  map3: [
    W({ e: 'A', t: 'worm', n: 5, gap: 1.3 }),
    W({ e: 'B', t: 'worm', n: 4, gap: 1.3 }, { e: 'C', t: 'worm', n: 4, gap: 1.3, delay: 2 }),
    W({ e: 'A', t: 'trojan', n: 3, gap: 1.5 }, { e: 'C', t: 'worm', n: 5, gap: 1.1 }),
    W({ e: 'B', t: 'flood', n: 2, gap: 3 }, { e: 'A', t: 'worm', n: 6, gap: 1.0 }),
    W({ e: 'C', t: 'ransom', n: 2, gap: 3 }, { e: 'B', t: 'trojan', n: 4, gap: 1.3 }),
    W({ e: 'A', t: 'hotspot', n: 3, gap: 2 }, { e: 'B', t: 'worm', n: 6, gap: 1.0 }),
    W({ e: 'C', t: 'sheller', n: 2, gap: 4 }, { e: 'B', t: 'flood', n: 2, gap: 3 }, { e: 'A', t: 'worm', n: 5, gap: 1.0 }),
    // 洪峰
    W({ e: 'A', t: 'worm', n: 8, gap: 0.6 }, { e: 'B', t: 'flood', n: 3, gap: 2.4 }, { e: 'C', t: 'worm', n: 8, gap: 0.6, delay: 1 }, { e: 'B', t: 'trojan', n: 4, gap: 1.2, delay: 3 }),
    W({ e: 'C', t: 'ransom', n: 2, gap: 3 }, { e: 'A', t: 'flood', n: 2, gap: 3 }, { e: 'B', t: 'hotspot', n: 3, gap: 1.8 }),
    W({ e: 'B', t: 'worm', n: 8, gap: 0.7 }, { e: 'C', t: 'sheller', n: 2, gap: 4 }, { e: 'A', t: 'trojan', n: 4, gap: 1.2 }),
    W({ e: 'A', t: 'hotspot', n: 4, gap: 1.5 }, { e: 'C', t: 'ransom', n: 2, gap: 3 }, { e: 'B', t: 'flood', n: 2, gap: 3 }),
    W({ e: 'C', t: 'worm', n: 9, gap: 0.6 }, { e: 'A', t: 'sheller', n: 2, gap: 4 }, { e: 'B', t: 'trojan', n: 5, gap: 1.1 }),
    W({ e: 'B', t: 'flood', n: 3, gap: 2.4 }, { e: 'A', t: 'worm', n: 7, gap: 0.8 }, { e: 'C', t: 'ransom', n: 2, gap: 3 }),
    W({ e: 'C', t: 'hotspot', n: 5, gap: 1.3 }, { e: 'B', t: 'worm', n: 8, gap: 0.7 }, { e: 'A', t: 'sheller', n: 2, gap: 4 }),
    W({ e: 'A', t: 'worm', n: 10, gap: 0.55 }, { e: 'C', t: 'flood', n: 3, gap: 2.2 }, { e: 'B', t: 'ransom', n: 3, gap: 2.4 }),
    W({ e: 'B', t: 'boss3', n: 1, gap: 1 }, { e: 'A', t: 'trojan', n: 5, gap: 1.1, delay: 4 }, { e: 'C', t: 'worm', n: 8, gap: 0.8, delay: 6 }),
  ],
};

// ---------- 经济 ----------
export const ECON = {
  startPower: 260, startIntel: 36, startCore: 120,
  powerPerSec: 1.6, waveIntel: 6, holdIntelPerNode: 1, holdIntelInterval: 5,
  sellRate: 0.6,
};

// ---------- 图鉴 / 手册文案 ----------
export const DOCS = {
  help: {
    title: '作战手册', tabs: null,
    html: `
<h3>战场</h3>
<p>战场是网络空间中悬浮的立体网格。敌人（蠕虫、木马、勒索者等）从<b>入口</b>沿<b>链路</b>涌向<b>出口（中枢）</b>，进入出口会使「中枢完整度」下降。你作为守护进程，在链路、节点与设备平台上部署设备阻挡并消灭它们。</p>
<h3>地形</h3>
<table>
<tr><th>地形</th><th>说明</th></tr>
<tr><td>链路</td><td>道路。防火墙与蜜罐可部署在入口、出口之外的链路上，阻挡敌人但不截断道路。</td></tr>
<tr><td>设备平台</td><td>部署拦截器、沙箱、修复进程的位置，与链路有高低区别，敌人不能通行。</td></tr>
<tr><td>障碍</td><td>数据设施、公网流、气隙等，不能通行也不能部署。</td></tr>
<tr><td>交换节点</td><td>链路交汇处。部署防火墙 / 网闸 / 应急隔离器会隔离节点使该格不能通行；解除后旁路直通。节点恢复直通后有短暂的再次隔离间隔。</td></tr>
<tr><td>旧链路</td><td>保留旧协议的道路：地面敌人经过减速、伪装木马显形；敌人选路时也会考虑其较慢的通行速度。</td></tr>
</table>
<h3>改道</h3>
<p>隔离节点会截断道路，各入口的路线同步重新收敛，场上敌人从当前位置沿新路转向（不瞬移、不穿墙）。操作前可预览各入口新路线；<b>任何会让某个入口或场上敌人无路可走的操作都会被拒绝</b>。Boss 的黑洞与锁死段、协议降级同样改变通行。</p>
<h3>资源</h3>
<p><b>算力</b>：随时间增长、消灭敌人回收，用于部署塔与备份还原。<b>情报</b>：波次奖励、消灭重点威胁、交战中守住隔离节点获得，用于隔离节点、升级分支与情报道具。两者不能互换。撤下塔退还部分算力，被摧毁不退款。</p>
<h3>状态</h3>
<table>
<tr><th>状态</th><th>效果</th><th>解除方式</th></tr>
<tr><td>显形</td><td>木马显形后可被远程单体攻击选中</td><td>沙箱检测 / 经过旧链路 / 被阻挡</td></tr>
<tr><td>护盾</td><td>吸收伤害</td><td>护盾值耗尽或被路由风暴削弱</td></tr>
<tr><td>加密</td><td>塔暂停攻击、治疗与技能，但不解除阻挡与节点隔离</td><td>修复进程治疗 / 冗余切换 / 备份还原 / 时间结束</td></tr>
</table>
<h3>操作</h3>
<p>中键拖动环绕视角，Shift+中键平移，滚轮缩放，Home 回到默认视角；左键点选与拖放部署。拖动卡片到地图上预览范围，拦截器需设定朝向。空格切换速度，P 暂停。战斗中可随时部署、升级、撤下、放技能、用道具。</p>`,
  },
  devices: {
    title: '设备手册', cards: [
      ...TOWER_ORDER.map(id => { const t = TOWERS[id]; return { name: `${t.icon} ${t.name}`, tag: t.cls, text: t.desc + (t.up ? ` 升级：生命 ${t.hp}→${t.up.hp}。` : '') + (t.branches ? ` 2 级分支二选一：${t.branches.map(b => b.name).join(' / ')}。` : '') }; }),
      ...ITEM_ORDER.map(id => { const it = ITEMS[id]; return { name: `${it.icon} ${it.name}`, tag: '道具', text: it.desc + ` 冷却 ${it.cd}s。` }; }),
    ],
  },
  threats: {
    title: '威胁档案', cards: [
      ...ENEMY_ORDER.map(id => { const e = ENEMIES[id]; return { name: `${e.icon} ${e.name}`, tag: '威胁', text: e.desc }; }),
      ...Object.values(BOSSES).map(b => ({ name: `${b.icon} ${b.name}`, tag: 'BOSS', text: b.desc })),
    ],
  },
  routes: {
    title: '地图档案', html: `
<h3>分段内网</h3><p>隔离<b>西边界节点</b>，入口 A 改走 DMZ 互联，与 B 汇流；隔离<b>核心前节点</b>，流量转向两侧外环与灾备环。</p>
<h3>骨干流域</h3><p>C、B 平时经<b>旧专线</b>汇流至汇聚节点前往数据中心 X；隔离<b>汇聚节点</b>可把它们导向数据中心 Y，同时改变与 A 的交战分布。</p>
<h3>气隙深层</h3><p>隔离<b>运维环</b>上的不同节点，入侵流量会在两侧狭窄通道之间转移，过程控制核心 X 与安全联锁核心 Y 的防守相互牵制。</p>`,
  },
};
