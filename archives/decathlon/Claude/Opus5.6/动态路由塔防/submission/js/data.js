// 单位、道具、状态、地形的数值与文案。说明文字直接引用数值，保证图鉴与实际一致。
export const RULES = {
  integrity: 20,
  isolateIntel: 3,          // 隔离一个节点消耗的情报
  nodeCooldown: 14,         // 恢复直通后的再次隔离间隔（秒）
  holdIntelEvery: 15,       // 交战中守住隔离节点，每隔多少秒得 1 情报
  waveIntel: 2,
  income: 2.6,              // 算力 / 秒
  refund: 0.6,
  revealHold: 2.5,          // 离开检测后显形保留时间
  legacySpeed: 0.5,
  intermission: 14,
  callBonus: 4,             // 提前迎战：每剩余 1 秒换多少算力
};

export const TOWERS = {
  firewall: {
    id: 'firewall', name: '防火墙', role: '阻挡', key: '1', color: '#ffd9a0', place: '链路 · 交换节点',
    cost: 90, slogan: '默认拒绝，逐包核验。',
    levels: [
      { name: '包过滤', hp: 620, cap: 3, dmg: 20, rate: 1.0, sweep: false },
      { name: '状态检测', hp: 920, cap: 5, dmg: 18, rate: 0.9, sweep: true, shieldMul: 2, up: { compute: 85 } },
    ],
    desc: d => `部署在链路上拦住占用总和不超过 ${d.cap} 的敌人并近身还击，超出的敌人继续前进，道路仍然直通。部署在交换节点上会隔离该节点，并拦截相邻链路上的敌人。`,
    upDesc: [null, '阻挡容量升到 5，还击由单体改为横扫全部被阻挡的敌人，对护盾造成双倍伤害。'],
  },
  honeypot: {
    id: 'honeypot', name: '蜜罐', role: '诱敌', key: '2', color: '#ffc14d', place: '仅链路',
    cost: 65, slogan: '开放端口：全部。真实服务：无。',
    levels: [{ name: '低交互', hp: 340, cap: 4, lure: 2.6, trap: 4, cd: 18 }],
    branches: {
      a: { name: '高交互', hp: 560, cap: 5, lure: 2.6, trap: 5.5, cd: 18, vuln: 0.45, up: { compute: 70, intel: 4 } },
      b: { name: '蜜网', hp: 460, cap: 9, lure: 3.8, trap: 3.5, cd: 18, thorn: 16, thornSlow: 0.6, up: { compute: 70, intel: 4 } },
    },
    skill: { name: '诱捕', icon: 'trap', desc: d => `困住被诱来和贴近蜜罐的地面敌人 ${d.trap} 秒，期间不能移动和攻击。冷却 ${d.cd} 秒。` },
    desc: d => `以伪造应答吸引路程 ${d.lure} 格内会攻击塔的地面敌人（占用合计 ${d.cap}），替其他塔承担攻击。耐久较低，不会被加密。`,
    upDesc: { a: '诱捕延长到 5.5 秒，被困目标受到的伤害提高 45%。适合配合集中火力。', b: '引诱范围扩大到 3.8 格，容量升到 9，诱捕缩短到 3.5 秒；攻击蜜罐的敌人每次受到 16 点反噬并减速 40%。适合应付成群蠕虫。' },
  },
  gate: {
    id: 'gate', name: '网闸', role: '隔离', key: '3', color: '#cfe3ea', place: '仅交换节点',
    cost: 45, slogan: '两侧主机，永不同时在线。',
    levels: [
      { name: '物理隔离', hp: 800 },
      { name: '单向光闸', hp: 1150, regen: 14, regenDelay: 4, failClosed: 7, up: { compute: 60 } },
    ],
    desc: d => `低成本隔离交换节点，耐久 ${d.hp}，不攻击。仍会受到敌人的攻击和破坏，被摧毁后节点旁路直通。`,
    upDesc: [null, '4 秒未受攻击后自行恢复生命；被摧毁时失效闭锁，节点再保持隔离 7 秒。'],
  },
  interceptor: {
    id: 'interceptor', name: '拦截器', role: '远程', key: '4', color: '#8fe8ff', place: '设备平台 · 有朝向', dir: true,
    cost: 100, slogan: '命中规则，丢弃会话。',
    levels: [{ name: '签名匹配', hp: 260, range: 4.6, arc: 110, dmg: 24, rate: 0.85 }],
    branches: {
      a: { name: '贯穿', hp: 300, range: 7, arc: 64, dmg: 74, rate: 2.1, pierce: true, width: 0.42, up: { compute: 110, intel: 4 } },
      b: { name: '压制', hp: 320, range: 4.4, arc: 150, dmg: 9, rate: 0.26, slow: 0.55, slowTime: 1.4, weaken: 0.6, up: { compute: 110, intel: 4 } },
    },
    desc: d => `在朝向决定的 ${d.arc}° 扇区内攻击 ${d.range} 格以内的单个目标，地面与飞行敌人都能打。不能主动选中未显形的目标。`,
    upDesc: { a: '射程 7 格、扇区收窄到 64°，沿直线贯穿路径上的全部敌人，未显形的目标也会被波及。适合长直道。', b: '高射速弹幕，优先扫射尚未减速的目标：移动减速 45%，攻击间隔延长 60%。适合守护阻挡塔。' },
  },
  sandbox: {
    id: 'sandbox', name: '沙箱', role: '检测 · 范围', key: '5', color: '#a8f0c0', place: '设备平台',
    cost: 135, slogan: '先放进来运行，再决定要不要放行。',
    levels: [
      { name: '静态分析', hp: 300, range: 3.3, detect: 3.3, scan: 0.9, dmg: 36, splash: 1.05, rate: 1.9 },
      { name: '动态引爆', hp: 400, range: 3.8, detect: 4.6, scan: 0.4, dmg: 44, splash: 1.25, rate: 1.9, zone: 3, zoneDps: 16, up: { compute: 130 } },
    ],
    desc: d => `检测半径 ${d.detect} 格，持续扫描 ${d.scan} 秒使伪装或潜伏的目标显形；向 ${d.range} 格内的地面敌人投放引爆舱，波及半径 ${d.splash} 格。`,
    upDesc: [null, '检测半径扩大到 4.6 格、扫描更快；引爆后留下 3 秒隔离场，持续伤害场内的地面敌人。'],
  },
  repair: {
    id: 'repair', name: '修复进程', role: '治疗', key: '6', color: '#7ff5d6', place: '设备平台',
    cost: 110, slogan: '服务降级不是服务中断。',
    levels: [
      { name: '热修补', hp: 270, range: 3.2, heal: 17, targets: 1, shield: 170, shieldTime: 9, cd: 26 },
      { name: '集群自愈', hp: 360, range: 4.0, heal: 15, targets: 3, shield: 240, shieldTime: 9, cd: 24, up: { compute: 115 } },
    ],
    skill: { name: '冗余切换', icon: 'shield', desc: d => `为范围内友塔提供 ${d.shield} 点护盾（${d.shieldTime} 秒），并立即解除加密。冷却 ${d.cd} 秒。` },
    desc: d => `不攻击敌人。每秒为 ${d.range} 格内受损最重的 ${d.targets} 座其他塔恢复 ${d.heal} 点生命，包括节点上的塔。`,
    upDesc: [null, '同时治疗 3 座塔，覆盖半径扩大到 4 格，冗余切换的护盾提高到 240 点。'],
  },
};
// 可部署地形：# 链路  N 交换节点  P 设备平台
export const TERR = { firewall: '#N', honeypot: '#', gate: 'N', interceptor: 'P', sandbox: 'P', repair: 'P' };
export const TOWER_ORDER = ['firewall', 'honeypot', 'gate', 'interceptor', 'sandbox', 'repair'];

export function towerStats(type, level, branch) {
  const d = TOWERS[type];
  if (level >= 2) return d.branches ? d.branches[branch] : d.levels[1];
  return d.levels[0];
}

export const ENEMIES = {
  worm: {
    id: 'worm', name: '蠕虫', cls: '自我复制', hp: 78, speed: 1.05, weight: 1, melee: 11, rate: 0.9, leak: 1, bounty: 6,
    desc: '数量众多的爬行体。被阻挡时持续啃咬挡住它的塔；首次经过直通的交换节点时复制出一个同伴，复制体不再复制。',
    counter: '在它抵达第一个交换节点之前消灭；蜜网与沙箱适合处理成群蠕虫。',
  },
  flood: {
    id: 'flood', name: '洪泛团', cls: '节点冲击', hp: 420, speed: 0.72, weight: 3, melee: 62, rate: 1.9, siege: 7, ramp: 0.15, rampMax: 3, leak: 3, bounty: 24, intel: 1,
    desc: '占用 3 点阻挡容量。会离开行进路线，向路程 7 格内被隔离节点的可通行一侧移动，重击节点上的塔或隔离器，连续冲击逐次加重 15%；打通后沿重新开放的道路前进。',
    counter: '在隔离节点旁布置修复进程与火力，或用蜜罐把它引开。',
  },
  trojan: {
    id: 'trojan', name: '木马', cls: '伪装', hp: 165, speed: 0.95, weight: 1, melee: 16, rate: 1.1, leak: 2, bounty: 12, disguise: true, payload: 110, payloadR: 1.9,
    desc: '伪装成正常封装数据包，显形前远程单体攻击不会选中它。沙箱检测、旧链路和阻挡会使其显形。未显形就被波及消灭时释放载荷，对 1.9 格内的塔造成 110 点伤害。',
    counter: '先让它显形再开火；贯穿与引爆可能提前打碎它的外壳。',
  },
  ransom: {
    id: 'ransom', name: '勒索者', cls: '远程压制', hp: 210, speed: 0.66, weight: 1, ranged: 30, rate: 2.4, range: 3.4, encrypt: 5, leak: 2, bounty: 18, intel: 1,
    desc: '边移动边攻击 3.4 格内的塔，平台上的塔也不例外，每次命中造成 30 点伤害并加密 5 秒。射程内有蜜罐时优先攻击蜜罐。',
    counter: '蜜罐不会被加密，可以替后排吸引它；冗余切换能立即解除加密。',
  },
  drone: {
    id: 'drone', name: '伪热点', cls: '飞行', hp: 88, speed: 0.95, weight: 0, fly: true, leak: 1, bounty: 9,
    desc: '沿无线层从入口直飞出口，不受地面道路和阻挡影响。',
    counter: '只有拦截器能打到它，把朝向对准入口与出口之间的连线。',
  },
  packer: {
    id: 'packer', name: '加壳器', cls: '支援', hp: 260, speed: 0.72, weight: 2, melee: 9, rate: 1.4, leak: 2, bounty: 20, intel: 1, shield: 75, shieldR: 2.3, shieldEvery: 6,
    desc: '每 6 秒为 2.3 格内没有护盾的同伴套上护盾，基础 75 点，随波次增强，可以打破。',
    counter: '升级后的防火墙对护盾造成双倍伤害；贯穿拦截器可以越过前排直接命中它。',
  },
  puppet: {
    id: 'puppet', name: '万傀', cls: '首领 · 僵尸网络', boss: true, hp: 6200, speed: 0.34, weight: 9, melee: 90, rate: 1.8, leak: 14, bounty: 200, intel: 6,
    surge: 13, surgeWarn: 3, surgeDmg: 420, surgeR: 7.5,
    desc: '操纵僵尸网络的傀儡主控。“洪峰”冲击 7.5 格内被隔离的节点，对塔造成 420 点伤害并直接冲毁隔离器；附近没有隔离节点时改为冲击 4.5 格内的阻挡塔，伤害为六成。生命降到 70% 和 35% 时各释放 7 只蠕虫。',
    counter: '预警有 3 秒，可以提前给节点套上护盾，或主动放弃节点让它走长路。',
    phases: ['牵线', '群发', '失控'],
  },
  mirage: {
    id: 'mirage', name: '蜃楼', cls: '首领 · 路由欺骗', boss: true, hp: 7400, speed: 0.36, weight: 9, melee: 80, rate: 1.8, leak: 14, bounty: 220, intel: 6,
    hole: 15, holeWarn: 3, holeTime: 10, storm: 11, stormR: 3.6, stormTime: 6,
    desc: '以虚假路由惑乱全网。“伪路由”在前方链路制造持续 10 秒的路由黑洞，迫使入口改道；生命低于 55% 后发动“路由风暴”，击碎 3.6 格内塔的护盾并造成 45 点伤害，6 秒内这些塔获得的护盾减少 65%，攻击与治疗放慢四成。',
    counter: '黑洞落点提前 3 秒标出，两座数据中心都要留有基本火力。',
    phases: ['海市', '风暴'],
  },
  umbra: {
    id: 'umbra', name: '蛰影', cls: '首领 · 核心威胁', boss: true, hp: 9000, speed: 0.36, weight: 9, melee: 100, rate: 1.7, leak: 20, bounty: 300, intel: 8, stealth: true,
    armor: 0.4, brood: 9, lock: 16, lockWarn: 3, lockTime: 11,
    desc: '攻击组织的核心威胁。潜伏阶段需要检测才能被远程单体攻击选中；生命降到 72% 后提权，受到的伤害降低 40%，每 9 秒放出 2 只木马；降到 38% 后转入破坏，周期性锁死前方一段运维环 11 秒。',
    counter: '沙箱覆盖运维环，诱捕对它只有一半时长；破坏阶段把火力留在另一侧通道。',
    phases: ['潜伏', '提权', '破坏'],
  },
};
export const ENEMY_ORDER = ['worm', 'flood', 'trojan', 'ransom', 'drone', 'packer', 'puppet', 'mirage', 'umbra'];

export const ITEMS = {
  isolator: {
    id: 'isolator', name: '应急隔离器', key: 'Q', target: '直通的交换节点', cost: { intel: 3 }, cd: 32, hp: 420, time: 22,
    desc: '临时隔离一个直通节点，耐久 420，有效期 22 秒，会被敌人冲毁。不产生情报。',
  },
  downgrade: {
    id: 'downgrade', name: '协议降级', key: 'W', target: '任意一片链路', cost: { intel: 3 }, cd: 34, radius: 1.6, time: 14,
    desc: '半径 1.6 格内的链路 14 秒内改用旧协议：地面敌人速度减半，木马显形，敌人按新的通行速度重新选路。',
  },
  backup: {
    id: 'backup', name: '备份还原', key: 'E', target: '一座受损或被加密的塔', cost: { compute: 70 }, cd: 20, ratio: 0.55,
    desc: '立即恢复一座塔 55% 的最大生命并解除加密。',
  },
};
export const ITEM_ORDER = ['isolator', 'downgrade', 'backup'];

export const STATUS = [
  { id: 'reveal', name: '显形', icon: 'eye', text: '伪装与潜伏失效，远程单体攻击可以选中。由沙箱检测、旧链路或阻挡触发，离开后保留 2.5 秒；木马一旦显形不再恢复伪装。' },
  { id: 'shield', name: '护盾', icon: 'shield', text: '先于生命吸收伤害。塔的护盾来自冗余切换，到时消散，持有期间不会被勒索者加密；敌人的护盾来自加壳器，打破为止。' },
  { id: 'encrypt', name: '加密', icon: 'lock', text: '塔暂停攻击、治疗和释放技能，但不解除阻挡或节点隔离。到时自行解除，也可用冗余切换或备份还原立即解除。蜜罐免疫。' },
  { id: 'slow', name: '减速', icon: 'slow', text: '移动变慢。来自旧链路、协议降级、压制弹幕与蜜网反噬，只取最强的一项。' },
  { id: 'trap', name: '诱捕', icon: 'trap', text: '不能移动和攻击。来自蜜罐技能，对首领只有一半时长。' },
  { id: 'block', name: '阻挡', icon: 'block', text: '停在塔前交战，占用塔的阻挡容量，道路仍然直通。塔被摧毁或撤下后敌人继续前进。首领无法被阻挡。' },
  { id: 'storm', name: '路由风暴', icon: 'storm', text: '护盾被击碎，6 秒内获得的护盾减少 65%，攻击与治疗放慢四成。来自蜃楼。' },
];

export const TERRAIN = [
  { id: 'link', name: '链路', text: '恶意程序与业务流量经过的道路。防火墙和蜜罐可以部署在入口、出口之外的链路上，阻挡敌人但不截断道路。' },
  { id: 'platform', name: '设备平台', text: '高出链路的浅色平台，部署拦截器、沙箱和修复进程。敌人不能通行。' },
  { id: 'obstacle', name: '障碍', text: '数据设施、公网流和气隙等。不能通行，也不能部署。' },
  { id: 'node', name: '交换节点', text: '链路交汇处的网络设备。部署防火墙、网闸或应急隔离器会隔离节点，这一格不能通行；解除后恢复直通，14 秒内不能再次隔离。' },
  { id: 'legacy', name: '旧链路', text: '保留旧协议的道路。地面敌人速度减半，伪装的木马显形；敌人选路时也会计入较慢的通行速度。' },
];
