/* 动态路由塔防 · 数据定义：塔、敌人、Boss、道具、状态、地形（说明文字与模拟逻辑共用，保证一致） */
(function (g) {
  'use strict';
  var TD = g.TD = g.TD || {};

  /* ───────────── 塔 ───────────── */
  TD.TOWERS = {
    firewall: {
      id: 'firewall', name: '防火墙', role: '阻挡', roleKey: 'block', place: ['link', 'node'],
      cost: { c: 60, i: 0 }, up: { c: 70, i: 0 }, color: '#ff7d4a',
      brief: '链路/节点 · 拦住有限数量的敌人并还击',
      desc: '承受近战攻击。部署在链路上时拦住有限数量的敌人并还击，超过阻挡容量的敌人继续前进；部署在交换节点上时隔离该节点，并拦截相邻链路上的敌人。',
      levels: [
        { hp: 420, cap: 2, dmg: 11, cd: 0.9, hits: 2, name: '包过滤' },
        { hp: 660, cap: 4, dmg: 19, cd: 0.8, hits: 3, name: '状态检测' }
      ],
      lv2: '阻挡容量 2→4，耐久与还击伤害提升，还击可同时命中 3 个被拦住的敌人。'
    },
    honeypot: {
      id: 'honeypot', name: '蜜罐', role: '诱敌阻挡', roleKey: 'block', place: ['link'],
      cost: { c: 50, i: 0 }, color: '#ffc23e',
      brief: '仅链路 · 吸引攻塔敌人，替其他塔挨打',
      desc: '以伪造应答吸引附近会攻击塔的地面敌人（蠕虫、洪泛团、勒索者），替其他塔承担攻击。耐久较低，但不会被加密。',
      levels: [{ hp: 340, cap: 1, taunt: 2.3, name: '伪造应答' }],
      branches: {
        A: {
          key: 'A', name: '镜像阵列', cost: { c: 60, i: 40 },
          desc: '耐久 ×2.5、吸引范围更大、阻挡容量 2；被近战攻击时把 40% 伤害反弹给攻击者。',
          stats: { hp: 760, cap: 2, taunt: 3.0, reflect: 0.4 }
        },
        B: {
          key: 'B', name: '逻辑炸弹', cost: { c: 60, i: 40 },
          desc: '“诱捕”冷却更短、困住时间更长，困住的敌人持续受伤；蜜罐被摧毁时爆炸，重创周围敌人。',
          stats: { hp: 440, cap: 1, taunt: 2.3, trapDur: 6, trapDps: 14, boom: 130, boomR: 2.2 }
        }
      },
      skill: { name: '诱捕', cd: 20, dur: 4, desc: '困住被诱来的敌人，使其无法移动和攻击。' }
    },
    gate: {
      id: 'gate', name: '网闸', role: '隔离', roleKey: 'block', place: ['node'],
      cost: { c: 30, i: 20 }, up: { c: 45, i: 15 }, color: '#6fd0ff',
      brief: '仅节点 · 低成本隔离节点，不攻击',
      desc: '低成本隔离交换节点，截断这一格的道路。耐久较高，不攻击敌人，但仍会受到敌人的攻击和破坏；被摧毁后节点旁路直通。',
      levels: [{ hp: 340, name: '物理隔离' }, { hp: 640, thorns: 7, name: '加固闸板' }],
      lv2: '耐久大幅提升，并反震攻击它的敌人。'
    },
    interceptor: {
      id: 'interceptor', name: '拦截器', role: '远程', roleKey: 'ranged', place: ['platform'],
      cost: { c: 90, i: 0 }, color: '#58e6ff',
      brief: '平台 · 朝向扇区内远程单体攻击，可打飞行',
      desc: '在朝向决定的扇形攻击区域内进行远程单体攻击，地面与飞行敌人都能打。部署时由你设定朝向。',
      levels: [{ hp: 170, range: 3.4, dmg: 26, cd: 0.75, half: 70, name: '定点拦截' }],
      branches: {
        A: {
          key: 'A', name: '贯穿', cost: { c: 80, i: 40 },
          desc: '射击贯穿一条直线上的最多 4 个敌人，适合对付排成一线的队列。',
          stats: { hp: 230, range: 3.9, dmg: 46, cd: 1.05, half: 70, pierce: 4 }
        },
        B: {
          key: 'B', name: '压制', cost: { c: 80, i: 40 },
          desc: '射速更快，命中后使目标减速 45%，适合拖住重型敌人和 Boss。',
          stats: { hp: 230, range: 3.9, dmg: 30, cd: 0.6, half: 70, slow: 0.45, slowDur: 2.5 }
        }
      }
    },
    sandbox: {
      id: 'sandbox', name: '沙箱', role: '检测与范围攻击', roleKey: 'area', place: ['platform'],
      cost: { c: 110, i: 0 }, up: { c: 90, i: 0 }, color: '#b98cff',
      brief: '平台 · 显形伪装目标，范围攻击地面敌人',
      desc: '检测范围内伪装或潜伏的目标使其显形，并对范围内的地面敌人进行范围攻击，适合处理汇聚的流量。不会攻击飞行敌人。',
      levels: [
        { hp: 180, range: 2.3, dmg: 12, cd: 1.2, name: '行为检测' },
        { hp: 250, range: 2.8, dmg: 20, cd: 1.0, bonus: 0.5, name: '深度分析' }
      ],
      lv2: '范围与伤害提升；对已显形的目标额外造成 50% 伤害。'
    },
    repair: {
      id: 'repair', name: '修复进程', role: '专职治疗', roleKey: 'support', place: ['platform'],
      cost: { c: 80, i: 0 }, up: { c: 70, i: 0 }, color: '#5dff9c',
      brief: '平台 · 持续治疗范围内其他塔',
      desc: '不攻击敌人，持续恢复范围内其他受损塔的生命，可治疗节点上的塔。',
      levels: [
        { hp: 150, range: 2.6, heal: 13, name: '热补丁' },
        { hp: 210, range: 3.1, heal: 24, name: '双活修复' }
      ],
      lv2: '治疗量与范围提升；“冗余切换”护盾更厚、冷却更短。',
      skill: { name: '冗余切换', cd: 26, shield: 80, dur: 8, desc: '为范围内友塔提供护盾并解除加密。' }
    }
  };
  TD.TOWER_ORDER = ['firewall', 'honeypot', 'gate', 'interceptor', 'sandbox', 'repair'];

  /* ───────────── 敌人 ───────────── */
  TD.ENEMIES = {
    worm: {
      id: 'worm', name: '蠕虫', hp: 58, speed: 1.45, block: 1, leak: 1, rewardC: 5, rewardI: 0,
      melee: { dmg: 11, cd: 0.9 }, color: '#ff5a6e',
      brief: '近战 · 被阻挡时攻击阻挡塔 · 首次过直通节点时复制',
      desc: '被阻挡时持续攻击挡住它的塔。首次经过直通的交换节点时复制出一个同伴（每个蠕虫只复制一次），复制出的蠕虫不再复制。被隔离的节点不会触发复制。'
    },
    flood: {
      id: 'flood', name: '洪泛团', hp: 230, speed: 0.95, block: 3, leak: 3, rewardC: 12, rewardI: 2, key: true,
      strike: { dmg: 65, cd: 1.5, reach: 10 }, color: '#ff9a3c',
      brief: '占 3 格阻挡 · 冲向被隔离的节点重击',
      desc: '占用较多阻挡容量。会离开当前行进路线，向附近被隔离节点的可通行一侧移动，重击节点上的塔或隔离器；打通后沿重新开放的道路前进。被链路上的阻挡塔拦住时也会重击它。'
    },
    trojan: {
      id: 'trojan', name: '木马', hp: 80, speed: 1.3, block: 1, leak: 2, rewardC: 7, rewardI: 1, key: true,
      disguised: true, payload: { dmg: 38, r: 1.9 }, color: '#9dff6a',
      brief: '伪装 · 显形前无法被远程单体选中',
      desc: '伪装成正常封装数据包，显形前不能被拦截器主动选中。沙箱检测、经过旧链路（含协议降级区域）或被阻挡都会使其显形。未显形就被范围攻击波及消灭时释放载荷，伤害附近的塔。'
    },
    ransom: {
      id: 'ransom', name: '勒索者', hp: 135, speed: 1.05, block: 1, leak: 3, rewardC: 12, rewardI: 3, key: true,
      ranged: { range: 2.8, dmg: 12, cd: 1.8, encrypt: 3.2 }, color: '#ff4fd8',
      brief: '远程 · 边走边打塔并施加加密',
      desc: '边移动边从远处攻击射程内的塔，包括设备平台上的塔，造成伤害并施加加密。会优先攻击射程内的蜜罐。'
    },
    hotspot: {
      id: 'hotspot', name: '伪热点', hp: 62, speed: 1.9, block: 0, leak: 1, rewardC: 6, rewardI: 0, flying: true, color: '#7fd8ff',
      brief: '飞行 · 沿无线层直飞出口',
      desc: '沿无线层从入口直飞出口，不受地面道路、阻挡和范围攻击影响，只有拦截器能攻击它。'
    },
    packer: {
      id: 'packer', name: '加壳器', hp: 170, speed: 0.95, block: 1, leak: 3, rewardC: 14, rewardI: 3, key: true,
      aura: { r: 1.8, shield: 42, cd: 3.2, max: 4 }, color: '#ffd76a',
      brief: '支援 · 为附近同伴套上可打破的护盾',
      desc: '周期性为附近同伴提供可被打破的护盾，保护成群敌人推进。迫使你在先处理支援者与集中攻击前排之间取舍。'
    }
  };
  TD.ENEMY_ORDER = ['worm', 'flood', 'trojan', 'ransom', 'hotspot', 'packer'];

  /* ───────────── Boss ───────────── */
  TD.BOSSES = {
    wankui: {
      id: 'wankui', name: '万傀', hp: 4200, speed: 0.5, block: 9, leak: 60, rewardC: 0, rewardI: 0, boss: true,
      slam: { dmg: 100, cd: 2.2, range: 1.6 },
      brief: '僵尸网络 · 洪峰冲毁隔离 · 释放蠕虫',
      desc: '以僵尸网络的群体控制为主题。周期性发动“洪峰”冲击被隔离的节点，重创节点上的塔并直接冲毁应急隔离器；生命降低后释放成群蠕虫，增加节点与阻挡塔的压力。',
      skills: [
        { name: '洪峰', desc: '预警后冲击被隔离的节点：节点上的塔受到 240 点伤害，应急隔离器被直接冲毁。' },
        { name: '傀儡增殖', desc: '生命低于 55% 后，每隔数秒在身周释放 4 只蠕虫。' }
      ]
    },
    shenlou: {
      id: 'shenlou', name: '蜃楼', hp: 5200, speed: 0.45, block: 9, leak: 60, rewardC: 0, rewardI: 0, boss: true,
      slam: { dmg: 100, cd: 2.2, range: 1.6 },
      brief: '路由欺骗 · 制造路由黑洞 · 路由风暴',
      desc: '以路由欺骗为主题。在前方链路制造临时“路由黑洞”，截断通行、迫使各入口改道；生命降低后发动“路由风暴”，击碎附近塔的护盾并造成干扰。',
      skills: [
        { name: '伪路由', desc: '预警后在前方的链路格生成路由黑洞，持续 9 秒，截断通行。只会选择不会封死任何入口或敌人的位置。' },
        { name: '路由风暴', desc: '生命低于 55% 后发动：击碎附近塔的护盾，并使其攻击与治疗速度降低 40%，持续 6 秒。' }
      ]
    },
    zheying: {
      id: 'zheying', name: '蛰影', hp: 4600, speed: 0.48, block: 9, leak: 60, rewardC: 0, rewardI: 0, boss: true,
      slam: { dmg: 110, cd: 2.0, range: 1.7 },
      brief: '潜伏—提权—破坏 · 锁死运维环',
      desc: '攻击组织的核心威胁，按“潜伏—提权—破坏”改变阶段。潜伏时需要被检测才能被拦截器选中；提权后强化护甲并放出木马；破坏阶段锁死前方一段运维环，改变道路。',
      skills: [
        { name: '潜伏', desc: '生命高于 66% 时：未被沙箱检测到、也未踏上旧链路时，拦截器无法选中它。' },
        { name: '提权', desc: '生命低于 66%：护甲强化（受到伤害 −40%），并周期性放出木马。' },
        { name: '破坏', desc: '生命低于 33%：预警后锁死前方一段运维环（连续 3 格）12 秒，迫使各入口重新收敛。' }
      ]
    }
  };

  /* ───────────── 道具 ───────────── */
  TD.ITEMS = {
    isolator: {
      id: 'isolator', name: '应急隔离器', res: 'i', cost: 30, cd: 20, dur: 16, hp: 170, target: '直通（未隔离）的交换节点',
      desc: '临时隔离一个直通节点。有耐久和有效期，会被敌人冲毁；不产生情报。'
    },
    downgrade: {
      id: 'downgrade', name: '协议降级', res: 'i', cost: 25, cd: 26, dur: 12, r: 1.6, target: '一片链路（半径 1.6 格内的链路格）',
      desc: '让一片链路暂时使用旧协议：经过的地面敌人减速并显形，敌人的路线随通行速度变化重新选择。'
    },
    restore: {
      id: 'restore', name: '备份还原', res: 'c', cost: 30, cd: 12, heal: 0.5, target: '一座塔',
      desc: '恢复一座塔 50% 的生命并解除加密。'
    }
  };
  TD.ITEM_ORDER = ['isolator', 'downgrade', 'restore'];

  /* ───────────── 状态与地形说明（图鉴共用） ───────────── */
  TD.STATUSES = [
    { id: 'reveal', name: '显形', icon: 'eye', desc: '伪装或潜伏的目标被沙箱检测、踏上旧链路（含协议降级区域）或被阻挡后显形。显形后拦截器才能选中它；木马显形后被消灭不再释放载荷。' },
    { id: 'shield', name: '护盾', icon: 'shield', desc: '吸收伤害直到被打破。敌人身上的护盾由加壳器提供；塔身上的护盾由修复进程的“冗余切换”提供。' },
    { id: 'encrypt', name: '加密', icon: 'lock', desc: '塔暂时停止攻击、治疗和释放技能，但不解除阻挡或节点隔离。蜜罐不会被加密。解除方式：修复进程“冗余切换”、道具“备份还原”，或等待时间结束。' },
    { id: 'slow', name: '减速', icon: 'slow', desc: '移动速度降低。来源：旧链路（通行速度减半）、协议降级、拦截器“压制”分支。旧链路与协议降级同时存在时仍为减半。' },
    { id: 'trap', name: '困住', icon: 'trap', desc: '蜜罐“诱捕”困住的敌人无法移动和攻击，困住期间仍可被攻击。' },
    { id: 'jam', name: '干扰', icon: 'jam', desc: '蜃楼“路由风暴”造成：塔的攻击与治疗速度降低 40%，持续 6 秒。' },
    { id: 'isolate', name: '节点隔离', icon: 'gate', desc: '节点上的防火墙、网闸或应急隔离器使这一格不能通行。塔被摧毁、撤下或隔离器失效后，设备旁路直通，道路重新打开。' },
    { id: 'cooldown', name: '再次隔离间隔', icon: 'clock', desc: '节点恢复直通后有 10 秒的再次隔离间隔，期间任何操作都不能重新隔离它。隔离消耗情报、撤下只返还部分算力，敌人也会攻击隔离点——反复改道并非无代价。' }
  ];
  TD.TERRAINS = [
    { id: 'link', name: '链路', desc: '恶意程序与业务流量经过的道路。防火墙和蜜罐可以部署在入口、出口之外的链路上；它们阻挡敌人，但不截断这条道路。' },
    { id: 'platform', name: '设备平台', desc: '高于链路的部署位置，敌人不能通行。拦截器、沙箱和修复进程只能部署在这里。' },
    { id: 'node', name: '交换节点', desc: '链路交汇处的网络设备。部署防火墙、网闸或插入应急隔离器会隔离节点，使这一格不能通行；解除隔离后恢复直通。' },
    { id: 'old', name: '旧链路', desc: '保留旧协议的道路：经过的地面敌人减速，伪装的木马显形。敌人选择路线时也会考虑其较慢的通行速度。不能部署。' },
    { id: 'obstacle', name: '障碍', desc: '数据设施、公网流和气隙等，不能通行，也不能部署。' },
    { id: 'entry', name: '入口', desc: '恶意程序进入战场的入口。流量预报按入口列出来袭威胁。' },
    { id: 'exit', name: '出口（核心）', desc: '敌人进入出口时中枢完整度下降，归零即失败。' }
  ];

  TD.ROLE_NAMES = { block: '阻挡', ranged: '远程', area: '检测 / 范围', support: '支援', item: '道具' };
})(typeof window !== 'undefined' ? window : globalThis);
