// 塔、敌人、Boss、道具的定义（数值 + 图鉴文案）

export const TOWERS = {
  firewall: {
    name: '防火墙', cls: 'block',
    desc: '部署在链路或交换节点上。承受近战攻击，拦住有限数量的敌人并还击；超过阻挡容量的敌人继续前进。部署在节点上时隔离该节点，并拦截相邻链路上的敌人。',
    cost: { compute: 60 }, nodeCost: { compute: 45, intel: 15 },
    place: ['link', 'node'],
    hp: 260, block: 3, dmg: 15, range: 1.7, interval: 0.9,
    nodeBlock: 2, nodeRange: 2.3,
    upCost: { compute: 90 },
    levels: [
      { hp: 260, block: 3, dmg: 15 },
      { hp: 420, block: 5, dmg: 26 },
    ],
    tip: '阻挡不改变道路通行状态；节点上的防火墙会隔离节点。',
  },
  honeypot: {
    name: '蜜罐', cls: 'block',
    desc: '仅可部署在链路上。以伪造应答吸引附近会攻击塔的地面敌人，替其他塔承担攻击；耐久较低，但不会被加密。主动技能「诱捕」困住被诱来的敌人。',
    cost: { compute: 45 },
    place: ['link'],
    hp: 120, taunt: 3.6, dmg: 0,
    skill: { name: '诱捕', cd: 20, dur: 3.2, desc: '困住范围内被诱敌的敌人，使其无法移动。' },
    upCost: { compute: 70, intel: 20 },
    branches: {
      a: { name: '深蜜网', desc: '诱敌范围大幅提升，耐久提升。', hp: 220, taunt: 5.6 },
      b: { name: '毒饵', desc: '被诱来的敌人持续受到灼烧伤害。', hp: 150, taunt: 3.6, burn: 9 },
    },
    tip: '勒索者会优先攻击射程内的蜜罐。',
  },
  gap: {
    name: '网闸', cls: 'block',
    desc: '仅可部署在交换节点上。低成本隔离节点，耐久较高，不攻击。用途是控制道路，仍会受到敌人的攻击和破坏。',
    cost: { compute: 20, intel: 10 },
    place: ['node'],
    hp: 420, dmg: 0,
    upCost: { compute: 60 },
    levels: [{ hp: 420 }, { hp: 700 }],
    tip: '节点恢复直通后有短暂的再次隔离间隔。',
  },
  interceptor: {
    name: '拦截器', cls: 'ranged',
    desc: '部署在设备平台上，有朝向。在朝向决定的扇形区域内进行远程单体攻击，地面与飞行敌人都能打。两个升级分支分别围绕贯穿攻击和压制减速展开。',
    cost: { compute: 75 },
    place: ['platform'],
    hp: 150, dmg: 26, range: 6.2, fov: 1.7, interval: 0.7, air: true,
    upCost: { compute: 110, intel: 20 },
    branches: {
      a: { name: '贯穿', desc: '攻击变为贯穿射线，命中朝向直线上的所有敌人。', dmg: 20, range: 7.0, pierce: true },
      b: { name: '压制', desc: '攻击附带压制减速，命中敌人移动速度下降。', dmg: 24, range: 6.2, slow: 0.45, slowDur: 2.2 },
    },
    tip: '伪热点（飞行）只能由拦截器对付；伪装中的木马无法被单体攻击选中。',
  },
  sandbox: {
    name: '沙箱', cls: 'ranged',
    desc: '部署在设备平台上。检测范围内伪装或潜伏的目标使其显形，并对地面敌人进行范围攻击，适合处理汇聚的流量。',
    cost: { compute: 70 },
    place: ['platform'],
    hp: 170, dmg: 18, range: 3.4, interval: 1.3, aoe: true, detect: true,
    upCost: { compute: 100 },
    levels: [
      { hp: 170, dmg: 18, range: 3.4 },
      { hp: 260, dmg: 30, range: 4.2 },
    ],
    tip: '检测可使伪装的木马与潜伏期的蛰影显形。',
  },
  repair: {
    name: '修复进程', cls: 'support',
    desc: '部署在设备平台上。不攻击敌人，持续恢复范围内其他受损塔的生命。主动技能「冗余切换」为附近友塔提供护盾并解除加密。',
    cost: { compute: 65 },
    place: ['platform'],
    hp: 160, heal: 11, range: 3.6,
    skill: { name: '冗余切换', cd: 25, shield: 160, range: 3.8, desc: '为范围内友塔提供护盾并解除加密状态。' },
    upCost: { compute: 95 },
    levels: [
      { hp: 160, heal: 11, range: 3.6 },
      { hp: 240, heal: 20, range: 4.4 },
    ],
    tip: '加密使塔暂时停止攻击、治疗和释放技能，但不解除阻挡或节点隔离。',
  },
};

export const ENEMIES = {
  worm: {
    name: '蠕虫', hp: 48, speed: 1.55, bounty: 10, leak: 2, blockCost: 1,
    melee: { dmg: 10, interval: 0.8, range: 1.5 },
    desc: '被阻挡时持续攻击挡住它的塔；首次经过直通的交换节点时复制出同伴，复制出的不再复制。',
    color: 0x7CFC9A,
  },
  flood: {
    name: '洪泛团', hp: 190, speed: 1.05, bounty: 22, leak: 5, blockCost: 3,
    melee: { dmg: 16, interval: 1.0, range: 1.6 },
    smash: { dmg: 42, interval: 1.2, range: 2.0, searchRadius: 4.5 },
    desc: '占用较多阻挡容量。会离开当前行进路线，向附近被隔离节点的可通行一侧移动，重击节点上的塔或隔离器；打通后沿重新开放的道路前进。',
    color: 0x4aa8ff,
  },
  trojan: {
    name: '木马', hp: 75, speed: 1.7, bounty: 14, leak: 3, blockCost: 1,
    melee: { dmg: 8, interval: 0.9, range: 1.5 },
    payload: { dmg: 34, radius: 2.1 },
    desc: '伪装成正常封装数据包，显形前不能被远程单体攻击主动选中；沙箱检测、旧链路和阻挡会使其显形。未显形就被范围攻击消灭时释放载荷，伤害附近的塔。',
    color: 0xffd24a,
  },
  ransom: {
    name: '勒索者', hp: 115, speed: 1.3, bounty: 18, leak: 4, blockCost: 1,
    ranged: { dmg: 14, interval: 1.6, range: 4.6, encrypt: 4 },
    desc: '边移动边从远处攻击射程内的塔，包括平台上的塔，造成伤害并施加加密；会优先攻击射程内的蜜罐。',
    color: 0xff5a7a,
  },
  fakeap: {
    name: '伪热点', hp: 60, speed: 2.3, bounty: 12, leak: 3, flying: true,
    desc: '沿无线层从入口直飞出口，不受地面道路和阻挡影响，只能由拦截器对付。',
    color: 0xc08cff,
  },
  packer: {
    name: '加壳器', hp: 150, speed: 1.2, bounty: 25, leak: 4, blockCost: 1,
    melee: { dmg: 8, interval: 1.1, range: 1.5 },
    aura: { radius: 3.1, shield: 45, interval: 0.6 },
    desc: '为附近同伴提供可被打破的护盾，保护成群敌人推进，迫使玩家考虑先处理支援者还是集中攻击前排。',
    color: 0xffa04a,
  },
};

export const BOSSES = {
  wangui: {
    name: '万傀', title: '僵尸网络傀儡王', map: 'map1', wave: 14,
    hp: 2000, speed: 0.6, bounty: 200, intelBounty: 60, leak: 30, blockCost: 4, boss: true,
    melee: { dmg: 26, interval: 1.0, range: 1.9 },
    desc: '以僵尸网络的群体控制为主题。「洪峰」冲击被隔离节点，重创塔并冲毁隔离器；生命降低后释放成群蠕虫，增加节点与阻挡塔的压力。',
    color: 0x9a5aff, scale: 1.9,
  },
  shenlou: {
    name: '蜃楼', title: '路由欺骗幻象', map: 'map2', wave: 15,
    hp: 2000, speed: 0.62, bounty: 250, intelBounty: 70, leak: 30, blockCost: 4, boss: true,
    melee: { dmg: 22, interval: 1.0, range: 1.9 },
    desc: '以路由欺骗为主题。「伪路由」在前方链路制造临时路由黑洞，截断通行、迫使各入口改道；生命降低后发动「路由风暴」，削弱附近塔的护盾。',
    color: 0x5ad8ff, scale: 1.9,
  },
  zhieying: {
    name: '蛰影', title: '攻击组织核心威胁', map: 'map3', wave: 16,
    hp: 2300, speed: 0.65, bounty: 300, intelBounty: 80, leak: 35, blockCost: 4, boss: true,
    melee: { dmg: 30, interval: 1.0, range: 2.0 },
    desc: '按「潜伏—提权—破坏」改变阶段：潜伏时需要检测才能被远程单体攻击选中，提权后强化护甲并放出木马，破坏阶段锁死前方一段运维环、改变道路。',
    color: 0xff3a5a, scale: 2.1,
  },
};

export const ITEMS = {
  isolator: {
    name: '应急隔离器', res: 'intel', cost: 15, cd: 20,
    desc: '临时隔离一个直通节点，有耐久和有效期，会被敌人冲毁，不产生情报。',
    dur: 14, hp: 150,
    target: 'node',
  },
  downgrade: {
    name: '协议降级', res: 'intel', cost: 20, cd: 25,
    desc: '让一片链路暂时使用旧协议，产生旧链路的减速和显形效果，敌人的路线随通行速度变化重新选择。',
    dur: 10, radius: 2.6,
    target: 'linkArea',
  },
  restore: {
    name: '备份还原', res: 'compute', cost: 50, cd: 15,
    desc: '恢复一座塔的部分生命并解除加密。',
    healFrac: 0.45,
    target: 'tower',
  },
};

export const STATUS_HELP = [
  { name: '检测/显形', desc: '沙箱检测、旧链路经过、被阻挡都会使伪装目标显形；显形后可被远程单体攻击选中。' },
  { name: '护盾', desc: '加壳器光环与「冗余切换」技能提供可被打破的护盾，优先吸收伤害。' },
  { name: '加密', desc: '勒索者的攻击使塔暂时停止攻击、治疗和释放技能，但不解除阻挡或节点隔离；可由修复进程技能或备份还原解除。' },
  { name: '减速', desc: '旧链路与「压制」分支使敌人移动变慢；敌人选择路线时会考虑通行速度。' },
  { name: '诱捕', desc: '蜜罐技能「诱捕」困住被诱来的敌人，使其无法移动。' },
];

export const TERRAIN_HELP = [
  { name: '链路', desc: '恶意程序与业务流量经过的道路。防火墙和蜜罐可以部署在入口、出口之外的链路上；它们阻挡敌人，但不截断这条道路。' },
  { name: '设备平台', desc: '部署远程和修复支援塔的位置，与链路有高低区别，敌人不能通行。' },
  { name: '障碍', desc: '数据设施、公网流和气隙等，不能通行，也不能部署。' },
  { name: '交换节点', desc: '链路交汇处的网络设备。部署防火墙、网闸或插入应急隔离器，会隔离节点，使这一格不能通行；解除隔离后恢复直通。' },
  { name: '旧链路', desc: '保留旧协议的道路，经过的地面敌人减速，伪装的木马显形。敌人选择路线时也会考虑其较慢的通行速度。' },
];
