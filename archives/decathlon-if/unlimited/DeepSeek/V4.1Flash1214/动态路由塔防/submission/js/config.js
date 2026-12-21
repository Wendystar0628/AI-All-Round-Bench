/* 网络安全攻防战 · 动态路由塔防 — 数据配置 */
(function (global) {
  'use strict';
  const CG = global.CG || (global.CG = {});

  const ENTRY_COLORS = { A: 0x45e6ff, B: 0xff67d8, C: 0xffb347 };
  const ENTRY_CSS = { A: '#45e6ff', B: '#ff67d8', C: '#ffb347' };
  const EXIT_CSS = '#8cffc1';

  const TOWER_TYPES = {
    firewall: {
      id: 'firewall', name: '防火墙', en: 'FIREWALL', role: '阻挡 · 隔离', icon: 'firewall',
      accent: '#ff9a4b', accentHex: 0xff8a3c,
      costC: 60, costI: 0, nodeIntel: 10, upgradeC: 65, branchIntel: 0,
      placement: 'lane_node', placementLabel: '链路 / 交换节点',
      desc: '网络边界的第一道防线。部署在链路上会拦住有限数量的地面敌人并还击；部署在交换节点上则隔离该节点，并自动拦截相邻链路上的敌人。',
      hp: [320, 520], cap: [3, 5], atk: [22, 36], rate: [0.58, 0.48], nodeRange: 1.45,
      skill: null,
      upgrades: [
        '二级防火墙加厚壁垒、扩容至可阻挡 5 个标准单位，并提升还击伤害。',
      ],
      tip: '链路上可承受近战攻击；节点上会隔离节点，加密时仍保持阻挡与隔离。'
    },
    honeypot: {
      id: 'honeypot', name: '蜜罐', en: 'HONEYPOT', role: '诱敌 · 阻挡', icon: 'honeypot',
      accent: '#ffd75e', accentHex: 0xffd24a,
      costC: 50, costI: 0, upgradeC: 60, branchIntel: 20,
      placement: 'lane', placementLabel: '仅链路',
      desc: '以伪造应答吸引附近会攻击塔的地面敌人，替其他设备承担攻击。自身不会被加密。主动技能“诱捕”可困住被诱来的敌人。',
      hp: [190, 270], lureRadius: [4.4, 5.6], trapDuration: [3.6, 4.4], trapCooldown: [14, 12],
      branches: [
        { id: 'deep', name: '拟态深诱', tag: '范围强化', desc: '诱饵半径提升至 6.4 格，诱捕持续时间提升至 5.4 秒，耐久提升至 320。', lureRadius: 6.4, trapDuration: 5.4, hp: 320, skillCd: 14, vulnerable: 0 },
        { id: 'hive', name: '蜂窝阵列', tag: '控场强化', desc: '诱捕冷却缩短至 7 秒；被诱捕的敌人受到的伤害提高 35%。耐久提升至 270。', lureRadius: 5.6, trapDuration: 4.4, hp: 270, skillCd: 7, vulnerable: 0.35 }
      ],
      skill: { name: '诱捕', desc: '立即困住所有被该蜜罐诱来的敌人 3.6~5.4 秒，使其停止移动与攻击。', icon: 'trap' },
      tip: '不会被加密。优先承受攻击，为防火墙与拦截器争取输出时间。'
    },
    gateway: {
      id: 'gateway', name: '网闸', en: 'DATA DIODE', role: '隔离 · 高耐久', icon: 'gateway',
      accent: '#ffb35c', accentHex: 0xffad52,
      costC: 40, costI: 0, nodeIntel: 12, upgradeC: 55, branchIntel: 0,
      placement: 'node', placementLabel: '仅交换节点',
      desc: '低成本隔离交换节点的高耐久数据二极管。自身不攻击，但会截断道路并改变所有入口的寻路；仍会被敌人攻击和破坏。',
      hp: [440, 800], skill: null,
      upgrades: ['二级网闸增加装甲与结构强度，耐久提升至 800。'],
      tip: '隔离并非永久：节点被摧毁或撤下后会有一段再隔离冷却。守住隔离点才能持续控制路由。'
    },
    interceptor: {
      id: 'interceptor', name: '拦截器', en: 'INTERCEPTOR', role: '远程 · 有朝向', icon: 'interceptor',
      accent: '#65d8ff', accentHex: 0x5ed6ff,
      costC: 75, costI: 0, upgradeC: 80, branchIntel: 20,
      placement: 'platform', placementLabel: '仅设备平台',
      desc: '部署在设备平台上的远程单体炮台，攻击范围由朝向决定，可同时打击地面与飞行敌人。升级时在“贯穿”与“压制”两个互斥分支中选择。',
      hp: [190, 270], range: [4.9, 5.1], cone: 38, atk: [32, 33], rate: [0.6, 0.58],
      branches: [
        { id: 'pierce', name: '贯穿弹道', tag: '贯穿强化', desc: '每次射击发射贯穿弹道，对瞄准线上最多 4 个敌人造成伤害。射程提升至 5.4 格，单发伤害 36。', range: 5.4, atk: 36, rate: 0.74, pierce: 4, slow: 0, slowDur: 0, hp: 255 },
        { id: 'suppress', name: '压制射击', tag: '减速压制', desc: '高射速连射，使命中的敌人移动速度降低 38%，持续 1.8 秒。射击间隔缩短至 0.4 秒，单发伤害 24。', range: 5.0, atk: 24, rate: 0.4, pierce: 0, slow: 0.38, slowDur: 1.8, hp: 280 }
      ],
      skill: null,
      upgrades: ['二级拦截器提升耐久与射界，并解锁一个互斥分支。'],
      tip: '只有拦截器能攻击空中的伪热点。青色锥形为攻击区域，可用鼠标移动或 Q / E 调整朝向。'
    },
    sandbox: {
      id: 'sandbox', name: '沙箱', en: 'SANDBOX', role: '检测 · 范围攻击', icon: 'sandbox',
      accent: '#c58bff', accentHex: 0xb884ff,
      costC: 85, costI: 0, upgradeC: 85, branchIntel: 0,
      placement: 'platform', placementLabel: '仅设备平台',
      desc: '隔离检测环境。持续检测范围内伪装或潜伏的目标使其显形，并对范围内的地面敌人进行脉冲式范围攻击，适合处理汇聚的流量。',
      hp: [215, 330], range: [2.8, 3.4], atk: [24, 38], rate: [0.75, 0.7],
      skill: null,
      upgrades: ['二级沙箱扩大检测与脉冲半径，并提升范围伤害。'],
      tip: '范围伤害也会波及未显形的木马；若在未显形状态下击杀木马，会触发载荷伤害附近塔。'
    },
    repair: {
      id: 'repair', name: '修复进程', en: 'REPAIR DAEMON', role: '专职治疗 · 支援', icon: 'repair',
      accent: '#7dffaf', accentHex: 0x76ffa8,
      costC: 80, costI: 0, upgradeC: 85, branchIntel: 0,
      placement: 'platform', placementLabel: '仅设备平台',
      desc: '不攻击敌人。持续恢复范围内其他受损塔的生命。主动技能“冗余切换”为附近友塔提供护盾并解除加密，使关键节点的防守得以维持。',
      hp: [185, 290], range: [3.3, 4.1], heal: [10, 16], skillRange: [3.9, 4.7],
      skill: { name: '冗余切换', desc: '为附近所有友方塔提供相当于其最大生命 45%（二级 55%）的护盾，持续 8 秒，并立即解除其加密状态。', icon: 'shield', cooldown: [18, 16], shield: [0.45, 0.55], shieldDur: 8 },
      upgrades: ['二级修复进程扩大治疗与技能范围，并提高持续治疗与护盾比例。'],
      tip: '护盾会优先吸收伤害。加密会暂停修复进程的治疗与技能，需等待加密结束或由冗余切换解除。'
    }
  };
  const TOWER_ORDER = ['firewall', 'honeypot', 'gateway', 'interceptor', 'sandbox', 'repair'];

  const ENEMY_TYPES = {
    worm: {
      id: 'worm', name: '蠕虫', en: 'WORM', icon: 'worm', category: '普通威胁',
      hp: 52, speed: 1.12, bounty: 8, intel: 0, leak: 2, block: 1, scale: 1.0,
      melee: { dmg: 8, interval: 0.7 },
      desc: '被阻挡时持续攻击挡住它的塔。首次经过直通的交换节点时会复制出同伴，复制体不再复制。',
      tactics: '用防火墙或蜜罐阻挡后集火；注意直通节点会让它分裂。'
    },
    flood: {
      id: 'flood', name: '洪泛团', en: 'FLOOD SWARM', icon: 'flood', category: '普通威胁',
      hp: 205, speed: 0.55, bounty: 22, intel: 1, leak: 5, block: 3, scale: 1.28,
      nodeAttack: { dmg: 42, interval: 1.65, isolatorDmg: 80 },
      desc: '占用较多阻挡容量。会离开当前路线，向附近被隔离节点的可通行一侧移动，重击节点上的塔或隔离器；打通后沿重新开放的道路前进。',
      tactics: '不要指望单一隔离节点能永久封路。用沙箱与贯穿火力在它靠近前削弱。'
    },
    trojan: {
      id: 'trojan', name: '木马', en: 'TROJAN', icon: 'trojan', category: '普通威胁',
      hp: 82, speed: 0.94, bounty: 12, intel: 1, leak: 3, block: 1, scale: 0.96,
      melee: { dmg: 11, interval: 0.75 }, attacksTower: true,
      desc: '伪装成正常封装数据包，显形前不能被远程单体攻击主动选中；沙箱检测、旧链路和阻挡会使其显形。未显形就被攻击波及消灭时释放载荷，伤害附近的塔。',
      tactics: '用沙箱或旧链路提前显形，避免在包裹状态下用范围伤害误杀。'
    },
    ransomware: {
      id: 'ransomware', name: '勒索者', en: 'RANSOMWARE', icon: 'ransomware', category: '普通威胁',
      hp: 105, speed: 0.68, bounty: 18, intel: 3, leak: 4, block: 1, scale: 1.04,
      ranged: { dmg: 15, interval: 2.35, range: 2.7, encrypt: 3.4 }, attacksTower: true,
      desc: '边移动边从远处攻击射程内的塔，包括平台上的塔，造成伤害并施加加密。会优先攻击射程内的蜜罐。',
      tactics: '加密会暂停攻击、治疗和技能，但不解除阻挡与隔离。用冗余切换或等待加密结束。'
    },
    hotspot: {
      id: 'hotspot', name: '伪热点', en: 'ROGUE AP', icon: 'hotspot', category: '飞行威胁',
      hp: 62, speed: 0.96, bounty: 12, intel: 1, leak: 1, block: 0, flying: true, scale: 0.92,
      desc: '沿无线层从入口直飞出口，不受地面道路和阻挡影响，只有拦截器能对它造成伤害。',
      tactics: '在入口到出口的直线无线层附近部署朝向合适的拦截器。'
    },
    packer: {
      id: 'packer', name: '加壳器', en: 'PACKER', icon: 'packer', category: '支援威胁',
      hp: 150, speed: 0.6, bounty: 20, intel: 3, leak: 4, block: 1, scale: 1.1,
      aura: { radius: 2.35, shield: 44, refresh: 0.5 },
      desc: '为附近同伴提供可被打破的护盾，保护成群敌人推进。只要加壳器存活，范围内的敌人会不断获得护盾。',
      tactics: '先处理支援者还是集中攻击前排，是每一波都需要重新判断的取舍。'
    },
    boss_wankui: {
      id: 'boss_wankui', name: '万傀', en: 'MYRIAD PUPPET', icon: 'boss_wankui', category: 'Boss · 分段内网', boss: true,
      hp: 4600, speed: 0.26, bounty: 160, intel: 30, leak: 28, block: 5, scale: 2.15,
      melee: { dmg: 42, interval: 1.1 },
      phases: ['群体控制', '崩解繁殖'],
      desc: '以僵尸网络群体控制为主题的 Boss。会发动“洪峰”冲击被隔离的节点，重创塔并冲毁隔离器；生命降低后释放成群蠕虫，增加节点与阻挡塔的压力。',
      tactics: '洪峰不会选择会封死道路的位置。保留沙箱与范围火力处理分裂出的蠕虫。'
    },
    boss_shenlou: {
      id: 'boss_shenlou', name: '蜃楼', en: 'MIRAGE ROUTER', icon: 'boss_shenlou', category: 'Boss · 骨干流域', boss: true,
      hp: 5200, speed: 0.28, bounty: 180, intel: 32, leak: 30, block: 5, scale: 2.25,
      phases: ['伪路由', '路由风暴'],
      desc: '以路由欺骗为主题的 Boss。“伪路由”会在前方链路制造临时路由黑洞，截断通行、迫使各入口改道；生命降低后发动“路由风暴”，削弱附近塔的护盾。',
      tactics: '黑洞会改选不会封死任何入口或地面敌人的位置；风暴会移除范围内护盾，注意分散布防。'
    },
    boss_zheying: {
      id: 'boss_zheying', name: '蛰影', en: 'THE LURKER', icon: 'boss_zheying', category: 'Boss · 气隙深层', boss: true,
      hp: 6000, speed: 0.27, bounty: 220, intel: 45, leak: 34, block: 5, scale: 2.3,
      melee: { dmg: 48, interval: 1.1 },
      phases: ['潜伏', '提权', '破坏'],
      desc: '攻击组织“蛰影”的核心威胁，按“潜伏—提权—破坏”改变阶段：潜伏时需要检测才能被远程单体攻击选中，提权后强化护甲并放出木马，破坏阶段锁死前方一段运维环、改变道路。',
      tactics: '用沙箱或旧工业总线让潜伏的蛰影显形。破坏阶段锁路前会有清晰的预警位置。'
    }
  };
  const ENEMY_ORDER = ['worm', 'flood', 'trojan', 'ransomware', 'hotspot', 'packer'];
  const BOSS_ORDER = ['boss_wankui', 'boss_shenlou', 'boss_zheying'];

  const ITEM_TYPES = {
    emergency_isolator: {
      id: 'emergency_isolator', name: '应急隔离器', en: 'EMERGENCY ISOLATOR', icon: 'isolator',
      resource: 'intel', cost: 22, cooldown: 16, place: 'node', placeLabel: '投放于交换节点',
      duration: 16, hp: 210,
      desc: '临时隔离一个直通节点，有耐久和有效期，会被敌人冲毁，不产生情报。持续时间结束后节点恢复直通并进入再隔离冷却。',
      tip: '快速改道而不必在节点上部署整座塔，适合应急，但无法获得“守住隔离节点”的持续情报。'
    },
    protocol_downgrade: {
      id: 'protocol_downgrade', name: '协议降级', en: 'PROTOCOL DOWNGRADE', icon: 'downgrade',
      resource: 'intel', cost: 28, cooldown: 22, place: 'area', placeLabel: '投放于链路区域', radius: 2.25,
      duration: 14,
      desc: '让一片链路暂时使用旧协议，产生旧链路的减速和显形效果，敌人的路线随通行速度变化重新选择。影响范围为以投放点为中心的 2.25 格。',
      tip: '会同时影响投放范围内的所有链路；确认前可预览各入口的新路线。'
    },
    backup_restore: {
      id: 'backup_restore', name: '备份还原', en: 'BACKUP RESTORE', icon: 'backup',
      resource: 'compute', cost: 35, cooldown: 14, place: 'tower', placeLabel: '投放于受损塔',
      healRatio: 0.55,
      desc: '恢复一座塔 55% 的最大生命并解除加密。不会恢复被摧毁的塔，也不会移除护盾。',
      tip: '对关键隔离节点上的塔使用，可以延长改道控制时间。'
    }
  };
  const ITEM_ORDER = ['emergency_isolator', 'protocol_downgrade', 'backup_restore'];

  const TERRAIN_INFO = [
    { id: 'lane', name: '链路', icon: 'lane', desc: '恶意程序与业务流量经过的道路。防火墙和蜜罐可以部署在入口、出口之外的链路上；它们阻挡敌人，但不截断这条道路。' },
    { id: 'platform', name: '设备平台', icon: 'platform', desc: '部署远程与修复支援塔的位置，与链路有高低区别，敌人不能通行。拦截器、沙箱、修复进程只能部署在这里。' },
    { id: 'node', name: '交换节点', icon: 'node', desc: '链路交汇处的网络设备。部署防火墙、网闸或插入应急隔离器，会隔离节点，使这一格不能通行；解除隔离后恢复直通，并有短暂再隔离冷却。' },
    { id: 'old', name: '旧链路', icon: 'old', desc: '保留旧协议的道路。经过的地面敌人减速，伪装的木马与潜伏的蛰影显形。敌人选择路线时也会考虑其较慢的通行速度。' },
    { id: 'obstacle', name: '障碍', icon: 'obstacle', desc: '数据设施、公网流和气隙等，不能通行，也不能部署。地图的建筑与设施会随网络类型而变化。' },
    { id: 'entrance', name: '入口', icon: 'entrance', desc: '恶意流量的来源。流量预报按入口列出每一波的威胁构成。' },
    { id: 'exit', name: '出口 · 中枢', icon: 'exit', desc: '保存全域数据的核心。敌人进入出口会降低中枢完整度，归零即失败。' }
  ];

  const STATUS_INFO = [
    { id: 'revealed', name: '显形 / 检测', icon: 'eye', desc: '沙箱检测、旧链路与阻挡会使伪装或潜伏的敌人显形。显形后才能被远程单体攻击主动选中。' },
    { id: 'shield', name: '护盾', icon: 'shield', desc: '护盾优先吸收伤害，拥有独立的护盾值。冗余切换可为友塔提供护盾；加壳器会为附近敌人套上可被打破的护盾；蜃楼的风暴会移除护盾。' },
    { id: 'encrypted', name: '加密', icon: 'lock', desc: '被勒索者加密的塔会暂时停止攻击、治疗和释放技能，但不解除阻挡、诱敌或节点隔离。等待加密结束，或用备份还原、冗余切换解除。' },
    { id: 'blocked', name: '阻挡关系', icon: 'block', desc: '链路上的防火墙会拦住有限数量的地面敌人。被拦住的敌人停止前进并与塔交战；超过容量或阻挡塔被摧毁后继续前进。' },
    { id: 'cooldown', name: '再隔离冷却', icon: 'cooldown', desc: '节点恢复直通后有约 8 秒的再隔离冷却，期间无法再次隔离该节点，防止几乎无代价地反复改道。' },
    { id: 'slow', name: '旧协议减速', icon: 'slow', desc: '旧链路和协议降级区域的地面敌人移动速度降低，寻路权重提高；路线会随通行速度变化重新收敛。' }
  ];

  const MAPS = [
    {
      id: 'map1', index: 0, name: '分段内网', en: 'SEGMENTED INTRANET', network: '企业内网', waves: 14,
      tagline: '办公、业务与灾备被 DMZ 切开，任何一道隔离都在重写流量。',
      difficulty: '入门 · 取舍清晰',
      briefing: '企业内网“分段内网”遭蠕虫与木马渗透：门户网站（A）与邮件网关（B）接入 DMZ，流量最终汇向核心数据库（X）。隔离西边界节点可让 A 折向 DMZ 互联并与 B 汇流；隔离核心前置节点，流量则转向两侧外环与灾备环。',
      tips: ['先把 A 的流量从西边界节点引向 DMZ 互联，观察预览路线。', '核心前置节点被隔离时，流量会绕行灾备环——注意洪水与 Boss。', '旧系统网段与两侧外环是慢速备用通道，适合用沙箱与修复进程策应。'],
      rows: [
        '..A.........B..',
        '..LLL.....LLL..',
        '..NLLLLNLLLLN..',
        '..PL.P.L.P.LP..',
        '..LLLLLNLLLLL..',
        '..O.PLLLLLP.O..',
        '..OP..PLP..PO..',
        '..O.PLLLLLP.O..',
        '..LLLLLNLLLLL..',
        '..L.P..L..P.L..',
        '..LLLLLXLLLLL..'
      ],
      nodeNames: {
        '2,2': '西边界节点', '7,2': 'DMZ 互联节点', '12,2': '东边界节点',
        '7,4': '业务汇聚节点', '7,8': '核心前置节点'
      },
      entrances: { A: '门户网站', B: '邮件网关' },
      exits: { X: '核心数据库' },
      environment: 'corporate',
      palette: { key: 0x8fd4ff, rim: 0x4a7dff, accent: 0x42e6ff, warm: 0xff9a4a, fog: 0x06101f, base: 0x0c1d33 },
      startCompute: 340, startIntel: 50, computeRate: 3.2, integrity: 100,
      demo: '分段取舍',
      waves: [
        { title: '边界探测', note: '蠕虫从两个入口试探边界。', groups: [g(0, 'A', 'worm', 7, 0.85), g(1.6, 'B', 'worm', 5, 0.95)] },
        { title: '热点冒烟', note: '伪热点沿无线层出现，拦截器才能对付它们。', groups: [g(0, 'A', 'worm', 9, 0.72), g(1.2, 'B', 'worm', 6, 0.85), g(4.2, 'B', 'hotspot', 3, 1.15)] },
        { title: '伪装包裹', note: '木马混在正常封装数据中，沙箱可使其显形。', groups: [g(0, 'A', 'worm', 8, 0.7), g(2.8, 'A', 'trojan', 3, 0.95), g(1.2, 'B', 'worm', 7, 0.8), g(5.0, 'B', 'hotspot', 3, 1.1)] },
        { title: '勒索信标', note: '勒索者会远程加密塔，优先攻击蜜罐。', groups: [g(0, 'A', 'worm', 9, 0.65), g(5.2, 'A', 'hotspot', 3, 1.0), g(1.4, 'B', 'ransomware', 3, 2.2), g(3.4, 'B', 'worm', 7, 0.75)] },
        { title: '流量回涌', note: '洪泛团首次出现，会冲击被隔离的节点。', groups: [g(0, 'A', 'flood', 2, 3.0), g(2.2, 'A', 'worm', 11, 0.55), g(0.8, 'B', 'worm', 8, 0.7), g(5.0, 'B', 'trojan', 3, 0.9)] },
        { title: '加壳集群', note: '加壳器为同伴提供可打破的护盾。', groups: [g(0, 'A', 'worm', 10, 0.6), g(3.0, 'B', 'packer', 2, 4.0), g(1.8, 'B', 'worm', 8, 0.65), g(4.6, 'A', 'ransomware', 2, 3.2)] },
        { title: '混合渗透', note: '飞行、伪装与远程压制同时到来。', groups: [g(0, 'A', 'trojan', 4, 0.8), g(1.2, 'A', 'worm', 10, 0.55), g(0.6, 'B', 'hotspot', 5, 0.75), g(3.0, 'B', 'flood', 1, 2.0), g(6.0, 'B', 'ransomware', 3, 2.0)] },
        { title: '双线挤压', note: '两个入口同时加压，网闸隔离不再只是封路。', groups: [g(0, 'A', 'flood', 2, 2.8), g(2.2, 'A', 'worm', 12, 0.5), g(6.0, 'A', 'hotspot', 4, 0.9), g(1.0, 'B', 'packer', 2, 3.5), g(3.0, 'B', 'ransomware', 3, 2.0), g(4.0, 'B', 'worm', 9, 0.6)] },
        { title: '蜂群噪声', note: '大量伪热点迫使你检查拦截器的朝向与覆盖。', groups: [g(0, 'A', 'hotspot', 6, 0.55), g(1.2, 'A', 'worm', 12, 0.45), g(0.8, 'B', 'flood', 2, 2.6), g(4.2, 'B', 'trojan', 4, 0.75), g(6.4, 'B', 'packer', 2, 3.2)] },
        { title: '持久施压', note: '多台勒索者与洪泛团协同推进。', groups: [g(0, 'A', 'flood', 3, 2.6), g(3.2, 'A', 'ransomware', 3, 2.0), g(4.6, 'A', 'worm', 11, 0.5), g(0.8, 'B', 'packer', 2, 3.0), g(2.2, 'B', 'hotspot', 6, 0.55), g(4.0, 'B', 'trojan', 4, 0.7)] },
        { title: '老化链路', note: '流量开始向备用通道溢出。', groups: [g(0, 'A', 'trojan', 5, 0.65), g(3.2, 'A', 'flood', 2, 2.4), g(7.0, 'A', 'hotspot', 4, 0.8), g(0.6, 'B', 'packer', 3, 2.8), g(2.6, 'B', 'worm', 12, 0.45), g(5.2, 'B', 'ransomware', 3, 2.0)] },
        { title: '高密度洪流', note: '两路同时爆发，修复进程与冗余切换很关键。', groups: [g(0, 'A', 'flood', 3, 2.4), g(2.0, 'A', 'worm', 14, 0.4), g(5.0, 'A', 'ransomware', 3, 1.8), g(0.6, 'B', 'packer', 3, 2.6), g(2.2, 'B', 'hotspot', 7, 0.5), g(5.0, 'B', 'trojan', 5, 0.65)] },
        { title: '中枢告急', note: '最后一波前的总攻。', groups: [g(0, 'A', 'flood', 3, 2.2), g(1.6, 'A', 'worm', 14, 0.4), g(3.6, 'A', 'packer', 2, 3.0), g(0.4, 'B', 'ransomware', 4, 1.7), g(3.0, 'B', 'flood', 2, 2.4), g(5.2, 'B', 'hotspot', 7, 0.45), g(6.6, 'B', 'trojan', 5, 0.65)] },
        { title: '万傀降临', boss: true, note: 'Boss“万傀”登场：洪峰冲击被隔离节点，半血后释放成群蠕虫。', groups: [g(1.6, 'A', 'boss_wankui', 1, 1, { boss: true }), g(3.0, 'B', 'worm', 10, 0.65), g(6.0, 'B', 'flood', 2, 2.6), g(9.0, 'B', 'packer', 2, 3.0), g(11.0, 'A', 'trojan', 4, 0.8), g(13.0, 'B', 'hotspot', 5, 0.6), g(19.0, 'B', 'flood', 2, 2.6)] }
      ]
    },
    {
      id: 'map2', index: 1, name: '骨干流域', en: 'BACKBONE BASIN', network: '跨网专线与双活数据中心', waves: 15,
      tagline: '公网流横贯战场，两座数据中心互为备份，穿越点决定一切。',
      difficulty: '进阶 · 双活路由',
      briefing: '跨网骨干由互联网（A）、分支专线（C）与云端互联（B）接入，通向互为备份的数据中心 X 与 Y。公网流横贯战场，专线隧道（x=4）与旧专线（x=12）是仅有的跨越点。C、B 平时经旧专线汇流至 Y；隔离双线汇聚节点，会把它们导向 X 并与 A 汇流。',
      tips: ['汇聚节点（12,2）同时承接 B 与 C，隔离它会同时改写两条路线。', '隔离任一数据中心前置节点，会使流量整体切换到另一座数据中心。', '协议降级投在隧道上会提高 A 的通行成本，可能令其改走旧专线。'],
      rows: [
        '..A.P.P.P.C.P.B..',
        '..LLLLLLLLLLLLL..',
        '..LLNLLLLLNLNLL..',
        '..PLLLLLLPP.LP...',
        '....L.......O....',
        '....L.......O....',
        '..LLNLLP.PLLNLL..',
        '..LLLLLP.PLLLLL..',
        '..LPLPLP.PLPLPL..',
        '..L.L.L...L.L.L..',
        '..LLXLL...LLYLL..'
      ],
      nodeNames: {
        '4,2': '互联网接入节点', '10,2': '分支专线节点', '12,2': '双线汇聚节点',
        '4,6': '隧道前置节点', '12,6': '旧专线汇聚节点'
      },
      entrances: { A: '互联网', B: '云端互联', C: '分支专线' },
      exits: { X: '数据中心 X', Y: '数据中心 Y' },
      environment: 'backbone',
      palette: { key: 0xa9c6ff, rim: 0x6b4dff, accent: 0x4ee6ff, warm: 0xff8f5a, fog: 0x070b1e, base: 0x0d1836 },
      startCompute: 360, startIntel: 54, computeRate: 3.4, integrity: 100,
      demo: '旁路直通',
      waves: [
        { title: '三线探测', note: '三个入口同时出现蠕虫。', groups: [g(0, 'A', 'worm', 7, 0.85), g(1.0, 'C', 'worm', 6, 0.9), g(1.4, 'B', 'worm', 6, 0.9)] },
        { title: '无线漂移', note: '伪热点沿无线层直飞数据中心。', groups: [g(0, 'A', 'worm', 9, 0.65), g(3.2, 'A', 'hotspot', 3, 1.0), g(0.8, 'C', 'worm', 7, 0.75), g(4.0, 'C', 'trojan', 3, 0.9), g(1.2, 'B', 'hotspot', 3, 1.0), g(2.8, 'B', 'worm', 6, 0.8)] },
        { title: '旧线回潮', note: '旧专线会减速并显形地面敌人。', groups: [g(0, 'A', 'worm', 9, 0.65), g(4.0, 'A', 'trojan', 3, 0.8), g(0.6, 'C', 'worm', 8, 0.65), g(3.6, 'C', 'ransomware', 2, 2.4), g(1.2, 'B', 'worm', 7, 0.7), g(4.2, 'B', 'hotspot', 3, 0.9)] },
        { title: '洪泛过境', note: '洪泛团寻找被隔离的节点。', groups: [g(0, 'A', 'flood', 2, 2.8), g(2.0, 'A', 'worm', 9, 0.55), g(1.0, 'C', 'worm', 8, 0.6), g(4.0, 'C', 'hotspot', 4, 0.8), g(0.8, 'B', 'worm', 8, 0.65), g(4.6, 'B', 'trojan', 3, 0.8)] },
        { title: '加壳车队', note: '护盾车队从云端互联驶入。', groups: [g(0, 'A', 'packer', 2, 3.4), g(1.4, 'A', 'worm', 9, 0.6), g(0.8, 'C', 'ransomware', 3, 2.0), g(2.8, 'C', 'trojan', 4, 0.75), g(1.0, 'B', 'flood', 1, 2.0), g(3.0, 'B', 'worm', 8, 0.65)] },
        { title: '双活争渡', note: '两座数据中心的压力开始分化。', groups: [g(0, 'A', 'flood', 2, 2.6), g(2.0, 'A', 'worm', 10, 0.5), g(0.6, 'C', 'packer', 2, 3.0), g(2.4, 'C', 'worm', 10, 0.55), g(1.2, 'B', 'ransomware', 3, 1.9), g(3.6, 'B', 'hotspot', 4, 0.8)] },
        { title: '隧道幽影', note: '木马与洪泛团同时试探两侧穿越点。', groups: [g(0, 'A', 'trojan', 5, 0.7), g(2.4, 'A', 'worm', 10, 0.5), g(0.6, 'C', 'flood', 2, 2.4), g(2.4, 'C', 'worm', 10, 0.5), g(1.0, 'B', 'packer', 2, 3.0), g(2.8, 'B', 'hotspot', 5, 0.65)] },
        { title: '勒索信标', note: '优先处理蜜罐，保护平台塔。', groups: [g(0, 'A', 'packer', 2, 3.0), g(2.0, 'A', 'ransomware', 3, 1.8), g(0.8, 'C', 'flood', 3, 2.4), g(2.8, 'C', 'worm', 10, 0.5), g(1.0, 'B', 'trojan', 5, 0.65), g(3.0, 'B', 'worm', 8, 0.55), g(6.0, 'B', 'hotspot', 4, 0.7)] },
        { title: '骨干拥塞', note: '流量在两个出口之间摇摆。', groups: [g(0, 'A', 'flood', 2, 2.4), g(2.0, 'A', 'hotspot', 6, 0.55), g(0.8, 'C', 'packer', 3, 2.8), g(2.2, 'C', 'ransomware', 3, 1.8), g(1.0, 'B', 'flood', 2, 2.4), g(2.8, 'B', 'worm', 10, 0.5)] },
        { title: '三线洪峰', floodPeak: true, note: '三入口同时大量出兵！守住两条穿越点。', groups: [g(0, 'A', 'flood', 3, 2.0), g(1.0, 'A', 'worm', 12, 0.4), g(4.2, 'A', 'hotspot', 6, 0.5), g(0.4, 'C', 'flood', 3, 2.0), g(1.4, 'C', 'worm', 12, 0.4), g(4.6, 'C', 'packer', 2, 2.8), g(0.8, 'B', 'flood', 3, 2.0), g(1.8, 'B', 'worm', 12, 0.4), g(5.2, 'B', 'ransomware', 3, 1.8)] },
        { title: '旧线过载', note: '汇聚节点成为争夺焦点。', groups: [g(0, 'A', 'packer', 3, 2.6), g(2.0, 'A', 'worm', 12, 0.45), g(0.6, 'C', 'flood', 2, 2.2), g(2.2, 'C', 'hotspot', 6, 0.55), g(4.2, 'C', 'ransomware', 3, 1.7), g(1.0, 'B', 'trojan', 5, 0.6), g(3.0, 'B', 'worm', 10, 0.5)] },
        { title: '双核拉扯', note: '尝试隔离数据中心前置节点，集中防守一座中心。', groups: [g(0, 'A', 'flood', 3, 2.1), g(2.0, 'A', 'ransomware', 3, 1.7), g(0.8, 'C', 'packer', 2, 2.6), g(2.4, 'C', 'hotspot', 6, 0.5), g(1.0, 'B', 'flood', 3, 2.1), g(2.8, 'B', 'worm', 12, 0.45), g(5.0, 'B', 'ransomware', 2, 1.8)] },
        { title: '骨干重压', note: '接近最终波，资源与冷却都要算清。', groups: [g(0, 'A', 'flood', 3, 2.0), g(2.0, 'A', 'worm', 14, 0.4), g(4.4, 'A', 'hotspot', 6, 0.5), g(0.4, 'C', 'flood', 3, 2.0), g(2.0, 'C', 'packer', 2, 2.6), g(4.0, 'C', 'ransomware', 3, 1.7), g(0.8, 'B', 'flood', 3, 2.0), g(2.4, 'B', 'worm', 12, 0.42)] },
        { title: '风暴前夜', note: '最后的总攻正在汇聚。', groups: [g(0, 'A', 'flood', 3, 1.9), g(1.6, 'A', 'packer', 2, 2.6), g(4.0, 'A', 'worm', 14, 0.4), g(7.0, 'A', 'hotspot', 6, 0.5), g(0.6, 'C', 'flood', 3, 1.9), g(2.2, 'C', 'ransomware', 4, 1.6), g(4.4, 'C', 'worm', 12, 0.4), g(1.0, 'B', 'flood', 3, 1.9), g(3.0, 'B', 'packer', 2, 2.8), g(5.0, 'B', 'worm', 12, 0.4)] },
        { title: '蜃楼降临', boss: true, note: 'Boss“蜃楼”登场：伪路由黑洞与路由风暴会改变战场。', groups: [g(1.4, 'C', 'boss_shenlou', 1, 1, { boss: true }), g(3.0, 'A', 'worm', 10, 0.6), g(6.0, 'B', 'flood', 3, 2.2), g(9.0, 'C', 'packer', 2, 2.8), g(11.0, 'A', 'hotspot', 5, 0.6), g(14.0, 'B', 'ransomware', 3, 1.8)] }
      ]
    },
    {
      id: 'map3', index: 2, name: '气隙深层', en: 'AIR-GAP DEPTHS', network: '工控网络', waves: 16,
      tagline: '中央气隙把两个核心隔开，运维环上的每一次隔离都在两侧通道间转移压力。',
      difficulty: '硬核 · 双核牵制',
      briefing: '工控网络被中央气隙切开：运维跳板机（A）、办公网下行（B）与供应商远程维护（C）围绕气隙接入，出口是过程控制核心（X）与安全联锁核心（Y）。运维环在左右两侧各有一条狭窄通道；老工控总线（x=8）是较慢的支路。隔离运维环上的不同节点，会让入侵流量在两条通道间转移，两座核心的防守彼此牵制。',
      tips: ['隔离运维环西节点（4,2）会把 A 的流量推向右侧通道，与 C 争夺 Y。', '隔离东侧节点则让 B、C 转而涌向西侧通道。', '老工控总线会减速并显形，但路线选择时也会考虑它的慢速。'],
      rows: [
        '..AP.P..B.P..PC..',
        '..LLLL.LLL.LLLL..',
        '..LLNLLLNLLLNLL..',
        '....LP..O..PL....',
        '....L..POP..L....',
        '....LP..O..PL....',
        '....LP.POP.PL....',
        '....NLLLLLLLN....',
        '..LPLPLPLPLPLPL..',
        '..L.L.L.L.L.L.L..',
        '..LLXLL.L.LLYLL..'
      ],
      nodeNames: {
        '4,2': '运维环西节点', '8,2': '气隙北接入节点', '12,2': '运维环东节点',
        '4,7': '运维环西南节点', '12,7': '运维环东南节点'
      },
      entrances: { A: '运维跳板机', B: '办公网下行', C: '供应商远程维护' },
      exits: { X: '过程控制核心', Y: '安全联锁核心' },
      environment: 'industrial',
      palette: { key: 0xa9e3d0, rim: 0x2f8f84, accent: 0x4de8ff, warm: 0xff9a3c, fog: 0x07110f, base: 0x10201f },
      startCompute: 380, startIntel: 58, computeRate: 3.6, integrity: 100,
      demo: '蛰影现身',
      waves: [
        { title: '跳板试探', note: '三个入口出现零散蠕虫。', groups: [g(0, 'A', 'worm', 7, 0.85), g(1.0, 'B', 'worm', 7, 0.85), g(1.6, 'C', 'worm', 6, 0.9)] },
        { title: '无线泄漏', note: '伪热点从无线层越过气隙。', groups: [g(0, 'A', 'worm', 8, 0.7), g(3.4, 'A', 'hotspot', 3, 1.0), g(0.8, 'B', 'worm', 8, 0.72), g(4.0, 'B', 'hotspot', 2, 1.1), g(1.2, 'C', 'trojan', 3, 0.9), g(2.6, 'C', 'worm', 6, 0.8)] },
        { title: '总线下行', note: '加壳器混入办公网下行。', groups: [g(0, 'A', 'worm', 9, 0.65), g(0.8, 'B', 'packer', 2, 3.2), g(2.4, 'B', 'worm', 8, 0.65), g(1.0, 'C', 'flood', 1, 2.0), g(3.0, 'C', 'worm', 7, 0.7), g(5.0, 'C', 'hotspot', 3, 0.9)] },
        { title: '跳板勒索', note: '勒索者喜欢盯着蜜罐与平台塔。', groups: [g(0, 'A', 'flood', 2, 2.6), g(2.4, 'A', 'worm', 9, 0.55), g(0.8, 'B', 'trojan', 4, 0.8), g(2.8, 'B', 'worm', 8, 0.6), g(1.0, 'C', 'packer', 2, 2.8), g(3.2, 'C', 'hotspot', 4, 0.8)] },
        { title: '气隙回响', note: '旧总线的减速开始影响寻路。', groups: [g(0, 'A', 'ransomware', 3, 2.0), g(2.2, 'A', 'worm', 9, 0.55), g(0.6, 'B', 'flood', 2, 2.2), g(2.6, 'B', 'packer', 2, 2.8), g(1.0, 'C', 'worm', 10, 0.55), g(4.0, 'C', 'hotspot', 4, 0.75)] },
        { title: '双通道挤压', note: '两座核心同时承压。', groups: [g(0, 'A', 'packer', 2, 2.8), g(2.0, 'A', 'worm', 12, 0.45), g(0.6, 'B', 'trojan', 5, 0.65), g(2.4, 'B', 'ransomware', 2, 1.8), g(1.0, 'C', 'flood', 2, 2.2), g(3.0, 'C', 'worm', 8, 0.55)] },
        { title: '运维环告急', note: '隔离不同节点，引导它们进入你的火力区。', groups: [g(0, 'A', 'flood', 3, 2.2), g(1.8, 'A', 'worm', 10, 0.5), g(0.6, 'B', 'packer', 2, 2.8), g(2.4, 'B', 'worm', 10, 0.5), g(5.0, 'B', 'hotspot', 4, 0.7), g(1.2, 'C', 'trojan', 5, 0.65), g(3.2, 'C', 'ransomware', 3, 1.8)] },
        { title: '联锁测试', note: '加壳器与伪热点混编，先打谁？', groups: [g(0, 'A', 'packer', 3, 2.6), g(1.8, 'A', 'hotspot', 5, 0.65), g(0.6, 'B', 'flood', 2, 2.2), g(2.6, 'B', 'worm', 12, 0.45), g(1.0, 'C', 'ransomware', 4, 1.7), g(3.2, 'C', 'worm', 10, 0.5)] },
        { title: '工控总线过载', note: '勒索者与洪泛团同时施压。', groups: [g(0, 'A', 'flood', 3, 2.1), g(2.0, 'A', 'ransomware', 3, 1.8), g(0.6, 'B', 'packer', 3, 2.6), g(2.2, 'B', 'hotspot', 6, 0.55), g(1.0, 'C', 'flood', 2, 2.2), g(2.8, 'C', 'worm', 12, 0.45), g(5.6, 'C', 'trojan', 4, 0.7)] },
        { title: '双核牵制', note: '两个核心都会被试探。', groups: [g(0, 'A', 'trojan', 6, 0.65), g(2.0, 'A', 'worm', 14, 0.4), g(0.6, 'B', 'flood', 3, 2.0), g(2.2, 'B', 'worm', 12, 0.45), g(1.0, 'C', 'packer', 3, 2.6), g(3.0, 'C', 'ransomware', 4, 1.7), g(5.8, 'C', 'hotspot', 4, 0.7)] },
        { title: '供应商异常', note: '第三入口涌出高密度流量。', groups: [g(0, 'A', 'flood', 3, 2.0), g(1.6, 'A', 'packer', 2, 2.6), g(4.0, 'A', 'hotspot', 6, 0.5), g(0.4, 'B', 'flood', 3, 2.0), g(1.8, 'B', 'worm', 14, 0.4), g(0.8, 'C', 'flood', 3, 2.0), g(2.6, 'C', 'ransomware', 4, 1.7), g(5.0, 'C', 'worm', 12, 0.4)] },
        { title: '三线洪峰', floodPeak: true, note: '三入口同时大量出兵！两座核心都将被淹没。', groups: [g(0, 'A', 'flood', 3, 1.9), g(1.0, 'A', 'worm', 14, 0.38), g(3.4, 'A', 'hotspot', 6, 0.5), g(5.0, 'A', 'packer', 2, 2.6), g(0.4, 'B', 'flood', 3, 1.9), g(1.4, 'B', 'worm', 14, 0.38), g(4.2, 'B', 'packer', 2, 2.8), g(0.8, 'C', 'flood', 3, 1.9), g(2.0, 'C', 'ransomware', 4, 1.6), g(4.8, 'C', 'worm', 12, 0.4)] },
        { title: '安全联锁受压', note: '右通道的防线开始吃紧。', groups: [g(0, 'A', 'flood', 3, 1.9), g(1.8, 'A', 'packer', 3, 2.5), g(4.2, 'A', 'worm', 14, 0.4), g(0.4, 'B', 'flood', 3, 1.9), g(2.0, 'B', 'ransomware', 4, 1.6), g(0.8, 'C', 'flood', 3, 1.9), g(2.4, 'C', 'hotspot', 6, 0.5), g(4.8, 'C', 'trojan', 5, 0.65)] },
        { title: '总线崩解', note: '最后一波前的全面压迫。', groups: [g(0, 'A', 'flood', 3, 1.8), g(1.6, 'A', 'packer', 3, 2.5), g(3.8, 'A', 'ransomware', 4, 1.6), g(6.0, 'A', 'worm', 14, 0.4), g(0.4, 'B', 'flood', 3, 1.8), g(2.0, 'B', 'hotspot', 7, 0.5), g(4.4, 'B', 'worm', 14, 0.4), g(0.8, 'C', 'flood', 3, 1.8), g(2.4, 'C', 'packer', 3, 2.5), g(5.0, 'C', 'ransomware', 4, 1.6)] },
        { title: '风暴前夜', note: '蛰影的先遣群已经抵达气隙。', groups: [g(0, 'A', 'flood', 3, 1.8), g(1.6, 'A', 'worm', 16, 0.36), g(4.6, 'A', 'hotspot', 7, 0.45), g(7.2, 'A', 'packer', 2, 2.4), g(0.4, 'B', 'flood', 3, 1.8), g(2.0, 'B', 'packer', 3, 2.4), g(4.4, 'B', 'ransomware', 4, 1.6), g(0.8, 'C', 'flood', 3, 1.8), g(2.6, 'C', 'trojan', 6, 0.6), g(5.0, 'C', 'worm', 14, 0.38)] },
        { title: '蛰影现身', boss: true, note: 'Boss“蛰影”登场：潜伏—提权—破坏三阶段，锁死运维环并改写道路。', groups: [g(1.6, 'C', 'boss_zheying', 1, 1, { boss: true }), g(4.0, 'A', 'worm', 12, 0.55), g(8.0, 'B', 'flood', 3, 2.2), g(11.0, 'A', 'packer', 2, 2.6), g(13.0, 'B', 'hotspot', 6, 0.55), g(17.0, 'C', 'ransomware', 3, 1.8)] }
      ]
    }
  ];

  function g(t, entry, type, count, gap, extra) {
    return Object.assign({ t: t, entry: entry, type: type, count: count, gap: gap || 0.7 }, extra || {});
  }

  const DEMOS = [
    {
      id: 'demo-1', index: 0, mapId: 'map1', title: '分段取舍', subtitle: '分段内网 · 第 6 波',
      duration: 17.0, summary: '把网闸拖到西边界节点，预览中 A 折向 DMZ 互联；确认隔离后，办公网段前的敌人掉头。',
      captions: [
        { t: 0.0, end: 2.5, text: '【分段取舍】第 6 波：A、B 双入口承压，办公网段的蠕虫正在逼近西边界节点。' },
        { t: 2.5, end: 5.2, text: '守护进程选中「网闸」，拖向西边界节点——部署前先看清 A 的新路线。' },
        { t: 5.2, end: 8.3, text: '预览：A 将折向 DMZ 互联节点绕行，B 直行不受影响。确认隔离！' },
        { t: 8.3, end: 11.2, text: '节点隔离生效，路由重新收敛：办公网段前的敌人已掉头改走 DMZ。' },
        { t: 11.2, end: 15.2, text: 'DMZ 火力网接管改道流量；B 入口的加壳队伍仍在逼近，防线承受着实打实的伤害。' },
        { t: 15.2, end: 17.0, text: '一次隔离换来更长的路线与更集中的火力——这就是分段的取舍。' }
      ]
    },
    {
      id: 'demo-2', index: 1, mapId: 'map2', title: '旁路直通', subtitle: '骨干流域 · 三线洪峰',
      duration: 19.0, summary: '洪泛团冲垮节点上的网闸，C、B 的路线改回原来的数据中心；玩家同时在 A 的路线上投下协议降级。',
      captions: [
        { t: 0.0, end: 2.7, text: '【旁路直通】三线洪峰：双线汇聚节点上的网闸正在承受洪泛团的重击。' },
        { t: 2.7, end: 4.2, text: 'C、B 暂时被导向数据中心 X，与 A 汇流；但网闸耐久已经见底。' },
        { t: 4.2, end: 8.2, text: '洪泛团冲垮网闸并打通节点——设备旁路直通，C、B 的路线改回旧专线与数据中心 Y。' },
        { t: 8.2, end: 11.2, text: '守护进程在 A 的隧道链路上投放「协议降级」：范围与改道预览同步出现。' },
        { t: 11.2, end: 15.6, text: '旧协议生效：隧道变慢，A 的路线重新收敛；两台拦截器与沙箱在 Y 侧接住了压力。' },
        { t: 15.6, end: 19.0, text: '守方击退部分洪泛团，敌方也打出了设备损伤——旁路直通后的战斗仍在继续。' }
      ]
    },
    {
      id: 'demo-3', index: 2, mapId: 'map3', title: '蛰影现身', subtitle: '气隙深层 · 第 16 波',
      duration: 20.0, summary: '蛰影进入破坏阶段，锁死前方一段运维环，各入口路线重新收敛；玩家选中修复进程释放「冗余切换」。',
      captions: [
        { t: 0.0, end: 3.0, text: '【蛰影现身】气隙深层第 16 波：蛰影已进入提权阶段，运维环东段防守告急。' },
        { t: 3.0, end: 6.0, text: '蛰影即将进入“破坏”阶段，前方运维环出现锁死预警！' },
        { t: 6.0, end: 8.8, text: '运维环被锁死，各入口路线重新收敛——流量转向西侧通道，东段防火墙也濒临摧毁。' },
        { t: 8.8, end: 11.5, text: '守护进程选中修复进程，抢在防火墙倒下前释放「冗余切换」——护盾展开、加密解除。' },
        { t: 11.5, end: 15.0, text: '「冗余切换」为附近三座友塔提供护盾：拦截器重新开火，防火墙稳住阵脚。' },
        { t: 15.0, end: 18.0, text: '锁路解除，东段重新通行；但敌方压力不减，残血防火墙仍在硬撑。' },
        { t: 18.0, end: 20.0, text: '蛰影再次逼近——防火墙在最后时刻被击毁，守方仍保住了核心完整度。' }
      ]
    }
  ];

  // Fix one wave entry using positional helper robustly (keep explicit fields clean)
  (function normalizeWaves() {
    MAPS.forEach(function (map) {
      map.rows.forEach(function (row, i) {
        if (row.length !== map.rows[0].length) {
          throw new Error('Map ' + map.id + ' row ' + i + ' width mismatch: ' + row.length);
        }
      });
      map.waves = map.waves.map(function (w, i) {
        return {
          index: i + 1,
          title: w.title,
          note: w.note || '',
          boss: !!w.boss,
          floodPeak: !!w.floodPeak,
          groups: (w.groups || []).map(function (gr) {
            var isBoss = !!(ENEMY_TYPES[gr.type] && ENEMY_TYPES[gr.type].boss);
            var baseCount = gr.count == null ? 1 : gr.count;
            var factor = (i < 3 ? 0.72 : 0.8) * (gr.type === 'hotspot' ? 0.72 : (gr.type === 'flood' ? 0.85 : 1));
            return Object.assign({}, gr, {
              count: isBoss ? 1 : Math.max(1, Math.round(baseCount * factor)),
              gap: gr.gap || 0.7,
              t: gr.t || 0
            });
          })
        };
      });
    });
  })();

  function buildForecast(wave) {
    const byEntry = {};
    (wave.groups || []).forEach(function (gr) {
      const e = gr.entry || 'A';
      if (!byEntry[e]) byEntry[e] = { total: 0, types: {}, boss: null };
      const cnt = gr.count || 1;
      byEntry[e].total += cnt;
      byEntry[e].types[gr.type] = (byEntry[e].types[gr.type] || 0) + cnt;
      if (ENEMY_TYPES[gr.type] && ENEMY_TYPES[gr.type].boss) byEntry[e].boss = gr.type;
    });
    return byEntry;
  }

  function getWaveTotal(wave) {
    return (wave.groups || []).reduce(function (s, gr) { return s + (gr.count || 1); }, 0);
  }

  function getMap(id) { return MAPS.find(function (m) { return m.id === id; }); }

  CG.CONFIG = {
    ENTRY_COLORS, ENTRY_CSS, EXIT_CSS, TOWER_TYPES, TOWER_ORDER, ENEMY_TYPES, ENEMY_ORDER, BOSS_ORDER,
    ITEM_TYPES, ITEM_ORDER, TERRAIN_INFO, STATUS_INFO, MAPS, DEMOS,
    buildForecast, getWaveTotal, getMap,
    NODE_COOLDOWN: 8,
    SANDBOX_DETECT_BONUS: 0,
    COLORS: {
      friendly: 0xe8f4ff, friendlyMetal: 0x315a86, friendlyDark: 0x15263d,
      enemy: 0x3a1024, enemyMetal: 0x2b0d1f, enemyEye: 0xff365e,
      lane: 0x1a2c47, laneEdge: 0x2c5888, platform: 0x1e3554, platformRim: 0x67e6ff,
      old: 0x4a2c19, oldEdge: 0xff9c45
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
