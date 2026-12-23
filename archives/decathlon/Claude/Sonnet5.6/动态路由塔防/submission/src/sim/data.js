// Single source of truth for numbers and in-game descriptions.
// UI text that quotes a number reads it from here, so the codex cannot drift.

export const ECON = {
  maxIntegrity: 20,
  income: 1.7,          // compute per second during a wave
  incomePerWave: 0.09,  // added to income for every wave reached
  waveBonus: 28,
  waveBonusPer: 4,
  waveIntel: 1,
  refund: 0.5,          // fraction of invested compute returned on removal
  nodeCooldown: 8,      // seconds before a reopened node can be isolated again
  holdIntelEvery: 7,    // seconds of contested isolation per +1 intel
  countdown: 18,        // seconds between waves once spawning ends
  earlyBonus: 2,        // compute per second skipped when calling a wave early
};

export const TOWERS = {
  firewall: {
    id: 'firewall', name: '防火墙', en: 'FIREWALL', role: '阻挡', cost: 90, hp: 650, hotkey: '1',
    places: ['link', 'legacy', 'node'], nodeIntel: 2,
    block: 3, dmg: 18, interval: 0.7,
    desc: '承受近战冲击，在链路上拦住有限数量的敌人并还击；超过容量的敌人照常通过。部署在交换节点上时隔离该节点，并拦截从相邻链路经过的敌人。',
    upgrade: { cost: 110, hp: 1050, block: 4, dmg: 22, reflect: 0.3, name: '纵深防御', desc: '生命与容量提升，反弹 30% 受到的近战伤害，被拦下的敌人会被高温灼烧。' },
  },
  honeypot: {
    id: 'honeypot', name: '蜜罐', en: 'HONEYPOT', role: '诱敌', cost: 60, hp: 260, hotkey: '2',
    places: ['link', 'legacy'],
    lureRadius: 2.6, lureCap: 3, dmg: 4, interval: 1.0, encryptImmune: true,
    skill: { id: 'trap', name: '诱捕', cd: 16, dur: 3.5, desc: '困住所有被诱来的敌人，使其无法移动和攻击。' },
    desc: '以伪造应答吸引附近会攻击塔的地面敌人离开原路，替其他塔承担攻击。耐久较低，但不会被加密。',
    branches: {
      honeynet: { cost: 80, intel: 2, hp: 380, lureRadius: 3.8, lureCap: 6, name: '蜜网扩展', desc: '诱敌半径与容量大幅提升，连伪装中的木马也会被引来并现形。适合把人潮拖进沙箱火力。', luresTrojan: true },
      token: { cost: 80, intel: 2, hp: 340, lureRadius: 2.8, lureCap: 4, name: '蜜标反制', desc: '被诱来的敌人打上追踪标记：受到的一切伤害 +50%。诱捕期间持续造成伤害。适合放在拦截器射界里集火。', tag: 0.5, trapDps: 28 },
    },
  },
  gate: {
    id: 'gate', name: '网闸', en: 'AIR-GATE', role: '隔离', cost: 45, hp: 950, hotkey: '3',
    places: ['node'], nodeIntel: 2,
    block: 0,
    desc: '低成本隔离交换节点，耐久较高，不攻击。用来控制道路走向，仍会被敌人攻击和摧毁。',
    upgrade: { cost: 60, hp: 1500, failClosed: 6, name: '失效闭锁', desc: '生命提升；生命归零后闸门仍会锁死 6 秒才失守，留出补防时间。' },
  },
  interceptor: {
    id: 'interceptor', name: '拦截器', en: 'INTERCEPTOR', role: '远程', cost: 100, hp: 240, hotkey: '4',
    places: ['platform'], facing: true, air: true,
    len: 5, halfW: 1.3, dmg: 34, interval: 0.8,
    desc: '朝固定方向的区域内远程点射，地面与飞行目标都能打。优先打击离出口最近的目标。无法主动瞄准未显形的伪装目标。',
    branches: {
      pierce: { cost: 130, intel: 2, hp: 280, len: 7, halfW: 0.55, dmg: 78, interval: 1.7, name: '贯穿磁轨', desc: '射界变为细长直线，每一炮贯穿线上所有敌人（含飞行与伪装）。沿长直链路部署收益最高。' },
      suppress: { cost: 110, intel: 2, hp: 280, len: 5, halfW: 2.3, dmg: 12, interval: 0.24, slow: 0.45, slowDur: 1.4, name: '压制限速', desc: '射界加宽，高速连射并使目标限速 45%。优先寻找尚未被限速的目标。' },
    },
  },
  sandbox: {
    id: 'sandbox', name: '沙箱', en: 'SANDBOX', role: '检测·范围', cost: 130, hp: 280, hotkey: '5',
    places: ['platform'], detect: true,
    radius: 2.3, dmg: 21, interval: 1.1,
    desc: '使范围内的伪装与潜伏目标显形，并周期性引爆范围内所有地面敌人。适合处理汇聚的流量。',
    upgrade: { cost: 140, hp: 340, radius: 2.9, dmg: 26, stripShield: 3, name: '深度脱壳', desc: '范围与伤害提升，对护盾造成 3 倍伤害，专门对付加壳器。' },
  },
  repair: {
    id: 'repair', name: '修复进程', en: 'REPAIRD', role: '治疗', cost: 110, hp: 220, hotkey: '6',
    places: ['platform'],
    radius: 2.6, heal: 26, targets: 1,
    skill: { id: 'failover', name: '冗余切换', cd: 22, shield: 180, dur: 7, radius: 3.4, desc: '为周围友塔套上吸收伤害的护盾并解除加密。' },
    desc: '不攻击敌人，持续修复范围内受损最重的友塔。节点防线能守多久，取决于它。',
    upgrade: { cost: 110, hp: 300, radius: 3.2, heal: 30, targets: 2, name: '双线程修复', desc: '同时修复两座塔，范围扩大。' },
  },
};

export const TOWER_ORDER = ['firewall', 'honeypot', 'gate', 'interceptor', 'sandbox', 'repair'];

export const ENEMIES = {
  worm: {
    id: 'worm', name: '蠕虫', en: 'WORM', hp: 80, speed: 0.74, weight: 1, leak: 1, bounty: 6,
    melee: { dmg: 9, interval: 0.8 }, lurable: true, height: 0,
    threat: '复制',
    desc: '被阻挡时持续撕咬挡住它的塔。第一次经过直通的交换节点时复制出一个同伴（复制体不再复制）。',
  },
  flood: {
    id: 'flood', name: '洪泛团', en: 'FLOOD', hp: 480, speed: 0.5, weight: 3, leak: 3, bounty: 18,
    melee: { dmg: 50, interval: 1.8 }, slam: { dmg: 85, interval: 2.0 }, seek: 4.5, lurable: true, height: 0,
    threat: '节点冲击',
    desc: '海量请求抱成一团，占用 3 点阻挡容量。会离开当前路线扑向附近被隔离的节点，重击节点上的塔或隔离器；打通后沿重新开放的道路前进。',
  },
  trojan: {
    id: 'trojan', name: '木马', en: 'TROJAN', hp: 140, speed: 0.84, weight: 1, leak: 2, bounty: 10,
    melee: { dmg: 12, interval: 1.0 }, stealth: true, payload: { dmg: 90, radius: 1.7 }, height: 0,
    threat: '伪装',
    desc: '伪装成正常封装数据包，显形前拦截器无法主动瞄准。沙箱检测、旧链路与被阻挡会使它现形。未显形就被波及消灭时释放载荷，炸伤附近的塔。',
  },
  ransom: {
    id: 'ransom', name: '勒索者', en: 'RANSOM', hp: 230, speed: 0.54, weight: 2, leak: 2, bounty: 20, intel: 1,
    melee: { dmg: 14, interval: 1.2 }, ranged: { dmg: 30, interval: 2.6, range: 2.7, encrypt: 3.5 }, lurable: true, height: 0,
    threat: '远程加密',
    desc: '一边移动一边向射程内的塔发射加密锁，造成伤害并使塔暂时无法攻击、治疗和释放技能。优先攻击射程内的蜜罐。',
  },
  hotspot: {
    id: 'hotspot', name: '伪热点', en: 'ROGUE-AP', hp: 75, speed: 1.0, weight: 0, leak: 1, bounty: 9,
    flying: true, height: 1.3,
    threat: '飞行',
    desc: '沿无线层从入口直飞出口，无视地面道路与阻挡。只有拦截器能击落。',
  },
  packer: {
    id: 'packer', name: '加壳器', en: 'PACKER', hp: 290, speed: 0.6, weight: 2, leak: 2, bounty: 20, intel: 1,
    melee: { dmg: 12, interval: 1.2 }, shield: { amount: 95, interval: 4.5, radius: 1.8, max: 5 }, lurable: true, height: 0,
    threat: '护盾支援',
    desc: '周期性为附近同伴套上可被打破的护壳。先处理它，还是集中火力撕开前排，由你决定。',
  },
  boss_wankui: {
    id: 'boss_wankui', name: '万傀', en: 'BOTMASTER', hp: 5200, speed: 0.24, weight: 6, leak: 14, bounty: 200, intel: 6, boss: true,
    melee: { dmg: 120, interval: 1.6 }, lurable: false, height: 0,
    threat: '僵尸网络主控',
    desc: '僵尸网络的提线者。周期性发动“洪峰”冲击被隔离节点，重创节点上的塔并冲毁隔离器；生命降到 60% 与 30% 时释放成群蠕虫。',
    surge: { interval: 9, warn: 1.8, range: 6, ratio: 0.38, flat: 90, shock: 70, shockR: 2.3 },
  },
  boss_mirage: {
    id: 'boss_mirage', name: '蜃楼', en: 'MIRAGE', hp: 6200, speed: 0.27, weight: 6, leak: 14, bounty: 220, intel: 6, boss: true,
    melee: { dmg: 90, interval: 1.4 }, lurable: false, height: 0.3,
    threat: '路由欺骗',
    desc: '伪造路由的幻影。“伪路由”在前方链路制造临时路由黑洞，截断通行、迫使各入口改道；生命降到一半后发动“路由风暴”，剥离并削弱附近塔的护盾。',
    hole: { interval: 12, warn: 2.4, dur: 8 },
    storm: { interval: 8, radius: 4.2, dmg: 45 },
  },
  boss_shadow: {
    id: 'boss_shadow', name: '蛰影', en: 'SHADOW-APT', hp: 7600, speed: 0.22, weight: 8, leak: 14, bounty: 260, intel: 8, boss: true,
    melee: { dmg: 140, interval: 1.5 }, lurable: false, height: 0,
    ranged: { dmg: 55, interval: 4.2, range: 3.2, encrypt: 3 },
    threat: '高级持续威胁',
    desc: '攻击组织的核心威胁。潜伏阶段需检测才能被远程瞄准；提权阶段装甲强化（远程伤害 -40%）并放出木马；破坏阶段锁死前方一段运维环、逼迫全线改道。',
    lock: { interval: 14, warn: 2.6, dur: 11 },
    spawn: { interval: 9, count: 2 },
  },
};

export const ITEMS = {
  isolator: {
    id: 'isolator', name: '应急隔离器', en: 'ISOLATOR', cost: { intel: 3 }, cd: 22, hp: 320, dur: 11, hotkey: 'Z',
    target: '直通交换节点',
    desc: '临时隔离一个直通节点，持续 11 秒。自身有耐久、会被敌人冲毁，不产生情报。',
  },
  downgrade: {
    id: 'downgrade', name: '协议降级', en: 'DOWNGRADE', cost: { intel: 3 }, cd: 26, dur: 11, radius: 1, hotkey: 'X',
    target: '一片链路（3×3）',
    desc: '让 3×3 范围内的链路暂时使用旧协议：地面敌人减速、木马现形，入侵路线按新的通行速度重新选择。',
  },
  backup: {
    id: 'backup', name: '备份还原', en: 'RESTORE', cost: { compute: 70 }, cd: 16, heal: 0.55, hotkey: 'C',
    target: '一座友塔',
    desc: '恢复一座塔 55% 的生命并解除加密。',
  },
};
export const ITEM_ORDER = ['isolator', 'downgrade', 'backup'];

export const STATUS_TEXT = {
  encrypted: { name: '加密', desc: '塔暂时停止攻击、治疗和释放技能，但不解除阻挡或节点隔离。修复进程的“冗余切换”和“备份还原”可立即解除。', color: '#ff5ea8' },
  shield: { name: '护盾', desc: '优先吸收伤害。敌方护壳可被打破（深度脱壳沙箱打得更快）。', color: '#7fd8ff' },
  stealth: { name: '伪装 / 潜伏', desc: '显形前不能被远程单体攻击主动选中。沙箱检测、旧链路、协议降级和阻挡可使其显形。', color: '#b9c7ff' },
  slow: { name: '限速', desc: '移动速度降低。', color: '#8affc1' },
  trapped: { name: '诱捕', desc: '无法移动和攻击。', color: '#ffd166' },
  tagged: { name: '追踪标记', desc: '受到的伤害 +50%。', color: '#ffa94d' },
};

export const TERRAIN_TEXT = {
  link: { name: '链路', desc: '恶意程序与业务流量经过的道路。防火墙与蜜罐可部署在入口、出口以外的链路上，它们阻挡敌人但不截断道路。' },
  legacy: { name: '旧链路', desc: '保留旧协议的道路，经过的地面敌人减速、伪装的木马现形。敌人选路时会把这份缓慢算进去。' },
  node: { name: '交换节点', desc: '链路交汇处的网络设备。部署防火墙、网闸或插入应急隔离器即可隔离，使这一格不能通行；解除后恢复直通，8 秒内不能再次隔离。' },
  platform: { name: '设备平台', desc: '部署拦截器、沙箱与修复进程的位置，高于链路，敌人无法通行。' },
  obstacle: { name: '障碍设施', desc: '数据设施与机柜，不能通行也不能部署。' },
  gap: { name: '公网流 / 气隙', desc: '不能通行也不能部署的天然屏障。' },
  entry: { name: '入口', desc: '流量接入点。敌人从这里进入汐域。' },
  exit: { name: '中枢出口', desc: '保存全域数据的中枢。敌人抵达会使中枢完整度下降。' },
  blackhole: { name: '路由黑洞', desc: '蜃楼制造的临时断路。' },
  lock: { name: '锁死段', desc: '蛰影锁死的运维环段。' },
};
