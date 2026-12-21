// 《网络安全攻防战》数据定义：地图、塔、敌人、Boss、道具、状态
// 纯数据，不依赖 DOM / three.js，可在 Node 中直接导入做校验。

export const CELL = {
  VOID: 0, LINK: 1, OLD: 2, PLATFORM: 3, NODE: 4, ENTRANCE: 5, EXIT: 6, FACILITY: 7, FLOW: 8, GAP: 9,
};

export const OLD_COST = 2;      // 旧链路寻路代价（每格）
export const OLD_SPEED = 0.5;   // 旧链路上的移动速度倍率
export const RELOCK_TIME = 8;   // 节点恢复直通后，再次隔离前的间隔（秒）
export const REFUND = 0.6;      // 撤下塔返还的算力比例
export const INTEL_HOLD_TIME = 16; // 交战中守住一个隔离节点多少秒获得 1 点情报
export const MAX_STEP = 1 / 30; // 逻辑步长上限

export const TERRAIN_INFO = {
  [CELL.LINK]: { name: '链路', desc: '恶意程序与业务流量经过的道路。防火墙和蜜罐可以部署在这里；它们阻挡敌人，但不截断道路。' },
  [CELL.OLD]: { name: '旧链路', desc: '保留旧协议的道路。经过的地面敌人减速一半，伪装的木马会显形；敌人选择路线时也会把它算作更慢的路。' },
  [CELL.PLATFORM]: { name: '设备平台', desc: '高于链路的安全平台，可部署拦截器、沙箱和修复进程。敌人不能通行。' },
  [CELL.NODE]: { name: '交换节点', desc: '链路交汇处的网络设备。部署防火墙、网闸或插入应急隔离器会隔离节点，使这一格不能通行；设备被摧毁、撤下或失效后恢复直通，并在短时间内不能再次隔离。' },
  [CELL.ENTRANCE]: { name: '入口', desc: '入侵流量进入战场的位置。不能部署设备。' },
  [CELL.EXIT]: { name: '出口（核心）', desc: '敌人进入出口，中枢完整度下降。不能部署设备。' },
  [CELL.FACILITY]: { name: '数据设施', desc: '障碍：不能通行，也不能部署。' },
  [CELL.FLOW]: { name: '公网流', desc: '障碍：横贯战场的公共流量，不能通行，也不能部署。' },
  [CELL.GAP]: { name: '气隙', desc: '障碍：物理隔离留下的空隙，不能通行，也不能部署。' },
  [CELL.VOID]: { name: '空域', desc: '网络空间中没有设施的区域，不能通行，也不能部署。' },
};

export const STATUS_INFO = [
  { key: 'reveal', name: '显形', desc: '检测使伪装或潜伏的目标显形。显形后的目标才能被拦截器等远程单体攻击主动选中。显形来源：沙箱检测、经过旧链路或协议降级区域、被防火墙或蜜罐阻挡。' },
  { key: 'shield', name: '护盾', desc: '护盾吸收伤害，耗尽后消失。敌人身上的护盾由加壳器提供，可以被打破；友方塔的护盾由修复进程的“冗余切换”提供。' },
  { key: 'encrypt', name: '加密', desc: '被勒索者加密的塔暂时停止攻击、治疗和释放技能，但阻挡与节点隔离仍然有效。蜜罐不会被加密。解除方式：等待结束、备份还原、修复进程的“冗余切换”。' },
  { key: 'slow', name: '减速', desc: '移动速度降低。来源：旧链路、协议降级、压制拦截器。' },
  { key: 'stun', name: '困住', desc: '被蜜罐的“诱捕”困住，暂时无法移动和攻击。' },
  { key: 'mark', name: '标记', desc: '二级沙箱检测到的目标受到的所有伤害提高 20%，持续数秒。' },
  { key: 'jam', name: '路由抖动', desc: '蜃楼“路由风暴”留下的干扰：塔的攻击、治疗与技能恢复速度减半，持续数秒。' },
  { key: 'relock', name: '再次隔离间隔', desc: '节点恢复直通后的短暂间隔内不能再次隔离，用来防止在同一节点上无代价地反复改道。' },
];

// ---------------------------------------------------------------- 塔
export const TOWER_ORDER = ['firewall', 'honeypot', 'gatekeeper', 'interceptor', 'sandbox', 'repair'];

export const TOWERS = {
  firewall: {
    name: '防火墙', role: '阻挡', place: 'link', placeName: '链路 / 交换节点',
    cost: { compute: 60, intel: 0 }, nodeIntel: 1,
    hotkey: '1',
    desc: '承受近战攻击。在链路上拦住有限数量的敌人并还击，超过阻挡容量的敌人继续前进。部署在交换节点上时隔离该节点，并拦截相邻链路上的敌人。',
    upgrade: { cost: 70, desc: '耐久 320→520，阻挡容量 3→5，还击伤害 8→13。' },
    skill: null,
  },
  honeypot: {
    name: '蜜罐', role: '诱敌阻挡', place: 'link', placeName: '链路',
    cost: { compute: 45, intel: 0 },
    hotkey: '2',
    desc: '以伪造应答吸引附近会攻击塔的地面敌人，替其他塔承担攻击。耐久较低，但不会被加密。',
    upgrade: { cost: 55, intel: 1, desc: '升到 2 级时在两个互斥分支中二选一。' },
    branches: {
      A: { name: '幻影蜜罐', desc: '诱敌半径 2.3→2.9，阻挡容量 2→4，耐久提升；“诱捕”困住敌人的时间延长到 5.5 秒。' },
      B: { name: '爆裂蜜罐', desc: '“诱捕”同时对周围敌人造成 70 点爆炸伤害；蜜罐被摧毁时也会爆炸。' },
    },
    skill: { name: '诱捕', desc: '困住被诱来的敌人（被它阻挡或正被它吸引的敌人）数秒。' },
  },
  gatekeeper: {
    name: '网闸', role: '隔离', place: 'node', placeName: '交换节点',
    cost: { compute: 30, intel: 1 },
    hotkey: '3',
    desc: '低成本的隔离设备：隔离所在节点，不攻击。耐久较高，用来控制道路；仍会受到敌人的攻击和破坏。',
    upgrade: { cost: 45, desc: '耐久 340→600，并获得每秒 5 点的自恢复。' },
    skill: null,
  },
  interceptor: {
    name: '拦截器', role: '远程', place: 'platform', placeName: '设备平台（需设定朝向）',
    cost: { compute: 70, intel: 0 },
    hotkey: '4',
    desc: '在朝向决定的扇形攻击区域内进行远程单体攻击，地面与飞行敌人都能打。部署时由玩家设定朝向。',
    upgrade: { cost: 60, intel: 1, desc: '升到 2 级时在两个互斥分支中二选一。' },
    branches: {
      A: { name: '贯穿拦截', desc: '射线贯穿直线上最多 4 个敌人，单发伤害 11→15，射程 3.0→3.5。' },
      B: { name: '压制拦截', desc: '命中使敌人减速 45% 持续 1.6 秒，射速提高，射程 3.0→3.4，扇形更宽。' },
    },
    skill: null,
  },
  sandbox: {
    name: '沙箱', role: '检测 / 范围', place: 'platform', placeName: '设备平台',
    cost: { compute: 85, intel: 0 },
    hotkey: '5',
    desc: '检测范围内伪装或潜伏的目标使其显形，并对范围内的地面敌人进行范围攻击，适合处理汇聚的流量。',
    upgrade: { cost: 75, desc: '范围 2.0→2.4，脉冲伤害 6→10，检测更快，并使目标受到伤害提高 20%。' },
    skill: null,
  },
  repair: {
    name: '修复进程', role: '支援', place: 'platform', placeName: '设备平台',
    cost: { compute: 75, intel: 0 },
    hotkey: '6',
    desc: '不攻击敌人，持续恢复范围内其他受损塔的生命。',
    upgrade: { cost: 65, desc: '范围 2.3→2.7，治疗量 9→15/秒，可同时治疗 2 座塔；护盾 90→140。' },
    skill: { name: '冗余切换', desc: '为附近友塔提供护盾并解除加密。' },
  },
};

export function towerStats(type, level, branch) {
  switch (type) {
    case 'firewall':
      return level === 1
        ? { maxHp: 320, block: 3, dmg: 8, rate: 0.8 }
        : { maxHp: 520, block: 5, dmg: 13, rate: 0.7 };
    case 'honeypot':
      if (level === 1) return { maxHp: 120, block: 2, lure: 2.3, skillCd: 16, stun: 3.5, burst: 0 };
      if (branch === 'A') return { maxHp: 190, block: 4, lure: 2.9, skillCd: 14, stun: 5.5, burst: 0 };
      return { maxHp: 150, block: 2, lure: 2.3, skillCd: 16, stun: 2.0, burst: 70 };
    case 'gatekeeper':
      return level === 1 ? { maxHp: 340, regen: 0 } : { maxHp: 600, regen: 5 };
    case 'interceptor':
      if (level === 1) return { maxHp: 150, range: 3.0, half: 55, dmg: 11, rate: 0.66, pierce: 0, slow: 0 };
      if (branch === 'A') return { maxHp: 180, range: 3.5, half: 50, dmg: 15, rate: 0.66, pierce: 4, slow: 0 };
      return { maxHp: 180, range: 3.4, half: 60, dmg: 9, rate: 0.5, pierce: 0, slow: 0.45 };
    case 'sandbox':
      return level === 1
        ? { maxHp: 160, range: 2.0, dmg: 6, rate: 1.1, scan: 1.6, mark: 0 }
        : { maxHp: 200, range: 2.4, dmg: 10, rate: 1.1, scan: 1.0, mark: 3 };
    case 'repair':
      return level === 1
        ? { maxHp: 140, range: 2.3, heal: 9, targets: 1, skillCd: 18, shield: 90, shieldT: 6 }
        : { maxHp: 180, range: 2.7, heal: 15, targets: 2, skillCd: 16, shield: 140, shieldT: 8 };
    default:
      return {};
  }
}

// ---------------------------------------------------------------- 敌人
export const ENEMIES = {
  worm: {
    name: '蠕虫', hp: 26, speed: 1.0, reward: 5, core: 1, block: 1, melee: { dmg: 6, rate: 1.0 },
    tag: '近战攻塔',
    desc: '被阻挡时持续攻击挡住它的塔。首次经过直通的交换节点时复制出一个同伴，复制出的不再复制。',
  },
  swarm: {
    name: '洪泛团', hp: 120, speed: 0.62, reward: 14, core: 4, block: 3, melee: { dmg: 20, rate: 1.3 },
    nodeDmg: 34, key: true,
    tag: '节点冲击',
    desc: '占用 3 格阻挡容量。会离开当前行进路线，向附近被隔离节点的可通行一侧移动，重击节点上的塔或隔离器；打通后沿重新开放的道路前进。',
  },
  trojan: {
    name: '木马', hp: 60, speed: 0.9, reward: 12, core: 3, block: 1, disguised: true,
    payload: { dmg: 45, r: 1.8 },
    tag: '伪装',
    desc: '伪装成正常封装数据包。显形前不能被远程单体攻击主动选中；沙箱检测、旧链路和阻挡会使其显形。未显形就被范围攻击消灭时释放载荷，伤害附近的塔。',
  },
  ransom: {
    name: '勒索者', hp: 75, speed: 0.75, reward: 16, core: 3, block: 1,
    ranged: { dmg: 10, rate: 1.7, range: 2.8, encrypt: 3.5 },
    tag: '远程压制',
    desc: '边移动边从远处攻击射程内的塔，包括平台上的塔，造成伤害并施加加密。会优先攻击射程内的蜜罐。',
  },
  hotspot: {
    name: '伪热点', hp: 40, speed: 1.25, reward: 10, core: 2, flying: true,
    tag: '飞行',
    desc: '沿无线层从入口直飞出口，不受地面道路和阻挡影响，只有拦截器能攻击它。',
  },
  packer: {
    name: '加壳器', hp: 95, speed: 0.7, reward: 20, core: 2, block: 1,
    aura: { r: 1.8, shield: 28, rate: 4 }, key: true,
    tag: '护盾支援',
    desc: '为附近同伴提供可被打破的护盾，保护成群敌人推进。迫使防守方决定先处理支援者，还是集中攻击前排。',
  },
};

export const ENEMY_ORDER = ['worm', 'swarm', 'trojan', 'ransom', 'hotspot', 'packer'];

export const BOSSES = {
  wankui: {
    name: '万傀', title: '僵尸网络主控', hp: 2400, speed: 0.36, core: 60, block: 0,
    map: 'intranet', wave: 14,
    desc: '以僵尸网络的群体控制为主题。“洪峰”冲击被隔离节点，重创塔并冲毁隔离器；生命降低后释放成群蠕虫，增加节点与阻挡塔的压力。',
    phases: ['洪峰冲击', '释放蠕虫群', '释放蠕虫群'],
  },
  mirage: {
    name: '蜃楼', title: '路由欺骗者', hp: 3000, speed: 0.36, core: 60, block: 0,
    map: 'backbone', wave: 15,
    desc: '以路由欺骗为主题。“伪路由”在前方链路制造临时路由黑洞，截断通行、迫使各入口改道；生命降低后发动“路由风暴”，驱散附近塔的护盾并使它们迟缓。',
    phases: ['伪路由黑洞', '路由风暴', '路由风暴'],
  },
  zheying: {
    name: '蛰影', title: '蛰影核心', hp: 3400, speed: 0.33, core: 70, block: 0,
    map: 'airgap', wave: 16,
    desc: '攻击组织的核心威胁，按“潜伏—提权—破坏”改变阶段。潜伏时需要检测才能被远程单体攻击选中；提权后强化护甲并放出木马；破坏阶段锁死前方一段运维环、改变道路。',
    phases: ['潜伏', '提权', '破坏'],
  },
};

// ---------------------------------------------------------------- 道具
export const ITEM_ORDER = ['isolator', 'downgrade', 'restore'];
export const ITEMS = {
  isolator: {
    name: '应急隔离器', res: 'intel', cost: 1, cd: 20, place: '交换节点', target: 'node',
    hotkey: 'Q',
    desc: '临时隔离一个直通节点，持续 12 秒，有 150 耐久，会被敌人冲毁。不产生情报。',
  },
  downgrade: {
    name: '协议降级', res: 'intel', cost: 1, cd: 18, place: '链路', target: 'cell', radius: 1.5, dur: 10,
    hotkey: 'W',
    desc: '让一片链路（半径 1.5 格内）暂时使用旧协议 10 秒，产生旧链路的减速和显形效果；敌人的路线会随通行速度变化重新选择。',
  },
  restore: {
    name: '备份还原', res: 'compute', cost: 40, cd: 12, place: '己方塔', target: 'tower',
    hotkey: 'E',
    desc: '恢复一座塔 50% 的生命并解除加密。',
  },
};

// ---------------------------------------------------------------- 地图
// 字符：. 空域  - 链路  o 旧链路  P 设备平台  数字 交换节点  A/B/C 入口  X/Y 出口
//       # 数据设施  ~ 公网流  = 气隙
const W = (e, t, n, gap, at = 0) => ({ e, t, n, gap, at });

export const MAPS = [
  {
    id: 'intranet', name: '分段内网', kind: '企业网', waves: 14, theme: 'corp',
    hpScale: 1.0, start: { compute: 300, intel: 3 },
    brief: '门户网站与邮件网关接入 DMZ，南端是核心数据库。隔离西边界节点可让 A 折向 DMZ 互联与 B 汇流；隔离核心前节点则把流量逼向两侧外环。',
    design: '取舍：把 A 压到业务网段让两路汇成一路，火力集中但防火墙压力倍增；还是守住外环用长度换时间。',
    layout: [
      '...##..PPP..##.....',
      '.A---------------B.',
      '..PP3P-PPPPP4P.....',
      '..PP-P-ooooo-P.....',
      '..PP2PP#PPPP5P.....',
      '..PP-PPP#PPP-P.....',
      '..PP-PPPPPPP-P.....',
      '.----PPPPPPP-----..',
      '.oPP-----1---PPP-P.',
      '.oPPPPPPP-PPPPPP-P.',
      '.----------------..',
      '........PXP........',
      '....##.....##......',
    ],
    entrances: {
      A: { name: '门户网站' },
      B: { name: '邮件网关' },
    },
    exits: { X: { name: '核心数据库' } },
    nodes: {
      1: { name: '核心前节点', desc: '进入核心数据库前的最后节点。隔离后 A、B 分别转向旧系统外环与灾备环。' },
      2: { name: '西边界节点', desc: '办公网段通往核心一侧的边界。隔离后 A 改走 DMZ 互联，与 B 汇流。' },
      3: { name: '办公汇聚节点', desc: '办公网段的汇聚点。隔离后 A 改走 DMZ 互联进入业务网段。' },
      4: { name: '业务汇聚节点', desc: '业务网段的汇聚点。隔离后 B 经 DMZ 互联绕行办公网段。' },
      5: { name: '业务边界节点', desc: '业务网段通往核心一侧的边界。隔离后 B 经旧链路绕行办公网段。' },
    },
    waves: [
      [W('A', 'worm', 8, 1.1)],
      [W('B', 'worm', 8, 1.1), W('A', 'worm', 5, 1.0, 6)],
      [W('A', 'worm', 6, 1.0), W('B', 'swarm', 1, 1, 3), W('B', 'worm', 5, 1.0, 6)],
      [W('A', 'trojan', 3, 2.2), W('A', 'worm', 6, 1.0, 1), W('B', 'worm', 7, 1.0, 2)],
      [W('B', 'ransom', 2, 4), W('B', 'worm', 6, 1.0, 1), W('A', 'worm', 9, 0.9, 3)],
      [W('A', 'hotspot', 5, 1.4), W('B', 'hotspot', 4, 1.5, 3), W('B', 'worm', 8, 0.9, 1)],
      [W('A', 'packer', 1, 1, 4), W('A', 'worm', 11, 0.8), W('B', 'trojan', 4, 2.0, 2), W('B', 'worm', 5, 0.9, 1)],
      [W('A', 'swarm', 2, 5), W('A', 'worm', 9, 0.8, 1), W('B', 'swarm', 2, 5, 3), W('B', 'trojan', 4, 1.8, 1)],
      [W('A', 'ransom', 3, 3.5), W('A', 'hotspot', 5, 1.3, 2), W('B', 'ransom', 2, 4, 4), W('B', 'worm', 12, 0.7)],
      [W('A', 'packer', 2, 6), W('A', 'worm', 13, 0.7), W('B', 'packer', 1, 1, 5), W('B', 'trojan', 5, 1.6, 1), W('B', 'swarm', 1, 1, 9)],
      [W('A', 'swarm', 3, 4), W('A', 'ransom', 2, 4, 3), W('A', 'worm', 9, 0.7, 1), W('B', 'swarm', 2, 5, 2), W('B', 'hotspot', 6, 1.2, 4), W('B', 'worm', 9, 0.7, 1)],
      [W('A', 'trojan', 6, 1.5), W('A', 'packer', 2, 6, 2), W('A', 'worm', 11, 0.7, 1), W('B', 'ransom', 3, 3.5, 2), W('B', 'swarm', 2, 5), W('B', 'worm', 9, 0.7, 1)],
      [W('A', 'swarm', 3, 4), W('A', 'ransom', 3, 3.5, 2), W('A', 'hotspot', 6, 1.2, 4), W('A', 'worm', 11, 0.7, 1), W('B', 'packer', 2, 6), W('B', 'trojan', 6, 1.5, 2), W('B', 'swarm', 2, 5, 3), W('B', 'worm', 11, 0.7, 1)],
      [W('B', 'wankui', 1, 1, 2), W('A', 'worm', 12, 0.8), W('B', 'worm', 9, 0.8, 4), W('A', 'swarm', 2, 6, 8), W('B', 'trojan', 4, 2.0, 10)],
    ],
  },
  {
    id: 'backbone', name: '骨干流域', kind: '跨网专线与双活数据中心', waves: 15, theme: 'backbone',
    hpScale: 1.2, start: { compute: 320, intel: 3 },
    brief: '互联网、分支专线与云端互联通向互为备份的数据中心 X、Y。公网流横贯战场，专线隧道与旧专线是不同的跨越点。',
    design: '取舍：隔离汇聚节点能把 C、B 导向 X 与 A 合流，两座核心的防守相互牵制；旧专线较慢，却是 C、B 的默认近路。',
    layout: [
      '...........CB......',
      '-A-1-2-------3.....',
      '-PP-P-PPPPPPP-##...',
      '-PP-P-PPP#PPP-##...',
      '----P-PPPPPPP-##...',
      '-~~~~-~~~~~~~o~~~~~',
      '-~~~~-~~~~~~~o~~~~~',
      '--------------.....',
      '...PP4PPPPPPP5PP...',
      '...PP-PPPPPPP-PP...',
      '.....X#.....#Y.....',
      '..####...###..####.',
      '...................',
    ],
    entrances: {
      A: { name: '互联网' },
      B: { name: '云端互联' },
      C: { name: '分支专线' },
    },
    exits: { X: { name: '数据中心 X' }, Y: { name: '数据中心 Y' } },
    nodes: {
      1: { name: '互联网边界节点', desc: '互联网进入骨干网的边界。隔离后 A 改走公网桥。' },
      2: { name: '隧道节点', desc: '专线隧道的北端。A 的默认路线经过这里；隔离后 A 绕行公网桥。' },
      3: { name: '汇聚节点', desc: 'C、B 汇流后进入旧专线的节点。隔离后 C、B 改走专线隧道，双双改奔数据中心 X，与 A 合流。' },
      4: { name: 'X 接入节点', desc: '数据中心 X 的接入点。隔离后 X 方向的流量改奔 Y。' },
      5: { name: 'Y 接入节点', desc: '数据中心 Y 的接入点。隔离后 C、B 沿南岸改奔 X。' },
    },
    waves: [
      [W('C', 'worm', 8, 1.1)],
      [W('B', 'worm', 8, 1.1), W('C', 'worm', 5, 1.0, 5)],
      [W('A', 'worm', 8, 1.0), W('B', 'worm', 6, 1.0, 4)],
      [W('A', 'swarm', 1, 1, 3), W('A', 'worm', 6, 1.0), W('C', 'trojan', 3, 2.2, 2), W('C', 'worm', 4, 1.0, 1)],
      [W('B', 'ransom', 2, 4), W('B', 'worm', 6, 1.0, 1), W('A', 'worm', 8, 0.9, 3), W('C', 'worm', 6, 0.9, 5)],
      [W('A', 'hotspot', 5, 1.4), W('C', 'hotspot', 4, 1.5, 3), W('B', 'worm', 9, 0.9, 1)],
      [W('A', 'packer', 1, 1, 4), W('A', 'worm', 11, 0.8), W('B', 'trojan', 4, 2.0, 2), W('C', 'swarm', 2, 5, 3)],
      [W('A', 'ransom', 3, 3.5), W('A', 'trojan', 3, 2.0, 2), W('B', 'swarm', 2, 5), W('B', 'worm', 9, 0.8, 1), W('C', 'packer', 1, 1, 4), W('C', 'worm', 9, 0.8)],
      [W('A', 'worm', 14, 0.6), W('A', 'swarm', 3, 4, 2), W('A', 'hotspot', 5, 1.3, 5), W('B', 'worm', 14, 0.6), W('B', 'swarm', 3, 4, 2), W('B', 'ransom', 2, 4, 6), W('C', 'worm', 14, 0.6), W('C', 'swarm', 3, 4, 2), W('C', 'trojan', 4, 1.8, 6)],
      [W('A', 'packer', 2, 6), W('A', 'trojan', 5, 1.6, 1), W('A', 'worm', 9, 0.7), W('B', 'ransom', 3, 3.5, 2), W('B', 'hotspot', 5, 1.2, 4), W('C', 'swarm', 2, 5), W('C', 'worm', 11, 0.7, 1)],
      [W('A', 'swarm', 3, 4), W('A', 'ransom', 2, 4, 3), W('A', 'worm', 10, 0.7, 1), W('B', 'packer', 2, 6), W('B', 'trojan', 5, 1.6, 1), W('B', 'worm', 9, 0.7), W('C', 'hotspot', 6, 1.2, 3), W('C', 'swarm', 2, 5, 5)],
      [W('A', 'trojan', 6, 1.5), W('A', 'ransom', 3, 3.5, 2), W('A', 'worm', 10, 0.7, 1), W('B', 'swarm', 3, 4), W('B', 'packer', 1, 1, 5), W('B', 'worm', 11, 0.7, 1), W('C', 'ransom', 2, 4, 3), W('C', 'swarm', 2, 5, 1), W('C', 'worm', 11, 0.7)],
      [W('A', 'swarm', 4, 4), W('A', 'hotspot', 8, 1.1, 3), W('A', 'worm', 11, 0.7, 1), W('B', 'ransom', 4, 3), W('B', 'trojan', 6, 1.5, 2), W('B', 'swarm', 2, 5, 4), W('C', 'packer', 2, 6), W('C', 'swarm', 3, 4, 1), W('C', 'worm', 13, 0.6)],
      [W('A', 'packer', 2, 6), W('A', 'swarm', 3, 4, 1), W('A', 'ransom', 3, 3.5, 3), W('A', 'worm', 12, 0.6), W('B', 'swarm', 4, 4), W('B', 'trojan', 6, 1.5, 2), W('B', 'hotspot', 6, 1.2, 5), W('C', 'swarm', 3, 4, 2), W('C', 'ransom', 2, 4, 4), W('C', 'worm', 12, 0.6)],
      [W('A', 'mirage', 1, 1, 2), W('B', 'worm', 12, 0.8, 1), W('B', 'swarm', 3, 5, 6), W('C', 'swarm', 2, 6, 3), W('C', 'trojan', 4, 2.0, 8), W('C', 'ransom', 2, 4, 12), W('A', 'hotspot', 6, 1.3, 10)],
    ],
  },
  {
    id: 'airgap', name: '气隙深层', kind: '工控网', waves: 16, theme: 'airgap',
    hpScale: 1.3, start: { compute: 340, intel: 3 },
    brief: '运维跳板机、办公网下行与供应商远程维护围绕中央气隙接入，出口是过程控制核心 X 与安全联锁核心 Y。运维环绕过气隙连通南北，老工控总线是较慢的支路。',
    design: '取舍：隔离运维环上的不同节点，会让入侵流量在两侧狭窄通道间转移；西南、东南节点不能同时隔离，否则南北被彻底切断。',
    layout: [
      '...........A.......',
      'C-----------.......',
      '.PPPP-PPPPP-.PPP...',
      '....P1-------2P....',
      '....P-=======-P....',
      '....P-=======-P....',
      '....P-ooooooo-----B',
      '....P-==o====-P....',
      '....P-==o====-P....',
      '....P3-------4P....',
      '..PPPPP-PPP-PPPPP..',
      '.....PP-PPP-PP.....',
      '.......X...Y.......',
    ],
    entrances: {
      A: { name: '运维跳板机' },
      B: { name: '办公网下行' },
      C: { name: '供应商远程维护' },
    },
    exits: { X: { name: '过程控制核心' }, Y: { name: '安全联锁核心' } },
    nodes: {
      1: { name: '环西北节点', desc: '供应商远程维护进入运维环的入口。隔离后 C 沿接入总线绕到东北侧。' },
      2: { name: '环东北节点', desc: '跳板机进入右侧通道的门户。隔离后 A 改走左侧通道，奔向过程控制核心。' },
      3: { name: '环西南节点', desc: '左侧通道通往南岸的节点。隔离后 C 绕行顶部与右侧通道。' },
      4: { name: '环东南节点', desc: '右侧通道通往南岸的节点。隔离后 A、B 改走老工控总线或左侧通道，奔向过程控制核心。' },
    },
    waves: [
      [W('C', 'worm', 8, 1.1)],
      [W('A', 'worm', 7, 1.1), W('C', 'worm', 4, 1.0, 5)],
      [W('B', 'worm', 7, 1.0), W('A', 'worm', 4, 1.0, 4)],
      [W('A', 'trojan', 3, 2.2), W('A', 'worm', 6, 1.0, 1), W('C', 'swarm', 1, 1, 4), W('C', 'worm', 5, 1.0, 1)],
      [W('B', 'ransom', 2, 4), W('B', 'worm', 6, 1.0, 1), W('A', 'worm', 8, 0.9, 3), W('C', 'trojan', 3, 2.0, 5)],
      [W('A', 'hotspot', 5, 1.4), W('B', 'hotspot', 4, 1.5, 3), W('C', 'worm', 9, 0.9, 1)],
      [W('A', 'packer', 1, 1, 4), W('A', 'worm', 11, 0.8), W('B', 'swarm', 2, 5, 2), W('B', 'worm', 6, 0.9, 1), W('C', 'ransom', 2, 4, 3), W('C', 'worm', 6, 0.9, 1)],
      [W('A', 'ransom', 3, 3.5), W('A', 'swarm', 2, 5, 2), W('B', 'trojan', 5, 1.8), W('B', 'worm', 9, 0.8, 1), W('C', 'packer', 1, 1, 4), W('C', 'swarm', 2, 5, 1)],
      [W('A', 'swarm', 3, 4), W('A', 'worm', 11, 0.7, 1), W('B', 'packer', 2, 6), W('B', 'ransom', 2, 4, 3), W('B', 'worm', 9, 0.7, 1), W('C', 'trojan', 5, 1.6, 2), W('C', 'hotspot', 5, 1.3, 5)],
      [W('A', 'worm', 14, 0.6), W('A', 'swarm', 3, 4, 2), W('A', 'trojan', 4, 1.8, 5), W('B', 'worm', 14, 0.6), W('B', 'swarm', 3, 4, 2), W('B', 'ransom', 2, 4, 6), W('C', 'worm', 14, 0.6), W('C', 'swarm', 3, 4, 2), W('C', 'hotspot', 5, 1.3, 6)],
      [W('A', 'packer', 2, 6), W('A', 'trojan', 6, 1.5, 1), W('A', 'worm', 9, 0.7), W('B', 'swarm', 3, 4), W('B', 'ransom', 3, 3.5, 3), W('B', 'worm', 9, 0.7, 1), W('C', 'swarm', 2, 5, 2), W('C', 'packer', 1, 1, 5), W('C', 'worm', 11, 0.7, 1)],
      [W('A', 'ransom', 4, 3), W('A', 'hotspot', 6, 1.2, 3), W('A', 'worm', 11, 0.7, 1), W('B', 'swarm', 4, 4), W('B', 'trojan', 5, 1.6, 2), W('C', 'packer', 2, 6), W('C', 'swarm', 2, 5, 1), W('C', 'worm', 11, 0.7)],
      [W('A', 'swarm', 4, 4), W('A', 'packer', 2, 6, 2), W('A', 'worm', 12, 0.6, 1), W('B', 'ransom', 4, 3), W('B', 'trojan', 6, 1.5, 2), W('B', 'swarm', 2, 5, 5), W('C', 'swarm', 3, 4), W('C', 'hotspot', 6, 1.2, 4), W('C', 'worm', 12, 0.6, 1)],
      [W('A', 'trojan', 8, 1.3), W('A', 'ransom', 3, 3.5, 2), W('A', 'swarm', 3, 4, 4), W('B', 'packer', 2, 6), W('B', 'swarm', 4, 4, 1), W('B', 'worm', 12, 0.6, 2), W('C', 'ransom', 3, 3.5), W('C', 'swarm', 3, 4, 2), W('C', 'worm', 12, 0.6, 1)],
      [W('A', 'swarm', 4, 4), W('A', 'ransom', 3, 3.5, 2), W('A', 'hotspot', 8, 1.1, 4), W('A', 'worm', 10, 0.6, 1), W('B', 'swarm', 4, 4), W('B', 'packer', 2, 6, 2), W('B', 'trojan', 6, 1.5, 3), W('C', 'swarm', 4, 4, 1), W('C', 'trojan', 6, 1.5, 3), W('C', 'worm', 12, 0.6)],
      [W('A', 'zheying', 1, 1, 2), W('B', 'worm', 12, 0.8, 1), W('B', 'swarm', 3, 5, 6), W('B', 'trojan', 3, 2.0, 10), W('C', 'swarm', 3, 5, 3), W('C', 'ransom', 2, 4, 8), W('C', 'worm', 10, 0.8, 5), W('A', 'hotspot', 6, 1.3, 12)],
    ],
  },
];

// 入口颜色（路线标记）
export const ENTRANCE_COLORS = { A: '#3fd2ff', B: '#ffb648', C: '#c58bff' };
export const EXIT_COLORS = { X: '#7dffb0', Y: '#ffd76a' };
