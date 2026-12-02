(function () {
  'use strict';

  const ICONS = {
    wind: '<path d="M3 8h11c4 0 4-5 1-5-2 0-2 2-2 2M3 12h15c4 0 4 6 0 6-2 0-3-2-3-2M3 16h8"/>',
    fire: '<path d="M13 2c2 5-3 6-1 10 1-2 3-3 4-5 4 5 5 9 2 13-3 4-10 4-13 0-4-5 1-10 4-13 0 3 1 4 2 5 1-3 2-5 2-10Z"/>',
    water: '<path d="M12 2C9 7 5 10 5 15a7 7 0 0 0 14 0c0-5-4-8-7-13Z"/><path d="M9 16c0 2 1 3 3 3"/>',
    earth: '<path d="m3 18 5-9 4 5 3-8 6 12Z"/><path d="M3 21h18"/>',
    light: '<path d="m12 2 2.8 7.2L22 12l-7.2 2.8L12 22l-2.8-7.2L2 12l7.2-2.8Z"/><circle cx="12" cy="12" r="3"/>',
    dark: '<path d="M19 15A8 8 0 0 1 9 5a8 8 0 1 0 10 10Z"/><path d="m16 3 1 3 3 1-3 1-1 3-1-3-3-1 3-1Z"/>',
    sword: '<path d="m14 3 7-1-1 7-9 9-5-5Z"/><path d="m4 14 6 6M3 21l4-4M11 13l3 3"/>',
    spear: '<path d="m20 3-5 2-8 8 4 4 8-8Z"/><path d="m3 21 9-9M5 17l2 2"/>',
    staff: '<path d="M11 21 17 9"/><path d="M17 9c-5 2-6-5-2-6 4-1 7 3 5 6-1 2-3 2-3 0Z"/>',
    axe: '<path d="M7 21 16 6"/><path d="M13 4c4-3 8-1 9 3-4 0-7 2-9 6Z"/>',
    dagger: '<path d="m5 19 5-5M8 16l9-13 4-1-1 4-12 10ZM3 21l4-4"/>',
    gun: '<path d="M3 8h18v5H10l-2 6H4l2-6H3Z"/><path d="M14 8V5h4v3M17 13v4h-3"/>',
    mission: '<path d="M6 3h12v18l-6-4-6 4Z"/><path d="m9 8 2 2 4-4"/>',
    pin: '<path d="M19 10c0 5-7 12-7 12S5 15 5 10a7 7 0 1 1 14 0Z"/><circle cx="12" cy="10" r="2.5"/>',
    power: '<path d="m13 2-8 12h6l-1 8 9-13h-7Z"/>',
    chestBronze: '<path d="M3 9h18v11H3Z"/><path d="M3 9V6a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v3M8 9v11m8-11v11"/><path d="M10 12h4v4h-4Z"/>',
    chestSilver: '<path d="M3 9h18v11H3Z"/><path d="M3 9V6a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v3M8 9v11m8-11v11"/><path d="m12 11 1.5 3 3 1.5-3 1.5-1.5 3-1.5-3-3-1.5 3-1.5Z"/>',
    chestGold: '<path d="M3 9h18v11H3Z"/><path d="M3 9V6a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v3M8 9v11m8-11v11"/><path d="m12 10 2 4 4 2-4 2-2 4-2-4-4-2 4-2Z"/>',
    potion: '<path d="M9 2h6v5l4 7a5 5 0 0 1-4 8H9a5 5 0 0 1-4-8l4-7Z"/><path d="M7 14h10M9 5h6"/>',
    crystal: '<path d="m12 2 7 6-7 14L5 8Z"/><path d="m5 8 7 3 7-3M12 2v9"/>',
    badge: '<path d="m12 2 3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1Z"/>',
    hourglass: '<path d="M5 2h14M5 22h14M7 2v5l5 5-5 5v5M17 2v5l-5 5 5 5v5"/>',
    star: '<path d="m12 2 2.8 7.2L22 12l-7.2 2.8L12 22l-2.8-7.2L2 12l7.2-2.8Z"/>',
    ship: '<path d="M3 14h18l-4 6H7Z"/><path d="M12 14V3m0 0 7 7h-7M8 6h4"/>',
    check: '<path d="m4 12 5 5L20 6"/>',
    lock: '<rect x="5" y="10" width="14" height="11" rx="1"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3"/>',
    chevron: '<path d="m9 5 7 7-7 7"/>',
    book: '<path d="M3 4h7l2 2 2-2h7v16h-7l-2 2-2-2H3Z"/><path d="M12 6v16"/>',
    gear: '<circle cx="12" cy="12" r="4"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M19 5l-2 2M7 17l-2 2"/>',
    close: '<path d="m5 5 14 14M19 5 5 19"/>',
    attack: '<path d="m14 3 7-1-1 7-9 9-5-5Z"/><path d="m4 14 6 6M3 21l4-4"/>',
    health: '<path d="M12 21S3 15 3 9a5 5 0 0 1 9-3 5 5 0 0 1 9 3c0 6-9 12-9 12Z"/>',
    crit: '<path d="m12 2 2.6 6.4L21 11l-6.4 2.6L12 20l-2.6-6.4L3 11l6.4-2.6Z"/><path d="M19 3v4m-2-2h4"/>',
    defense: '<path d="m12 2 8 4v7c0 5-8 9-8 9s-8-4-8-9V6Z"/><path d="m8 12 3 3 5-6"/>',
    exp: '<path d="M4 20 20 4M8 4h12v12"/><path d="M4 12v8h8"/>',
    feather: '<path d="M20 3C9 2 4 8 5 16l3 3C17 20 22 13 20 3Z"/><path d="M3 22 16 8M8 17v-5m4 1h5"/>',
    scroll: '<path d="M6 3h12v18H6Z"/><path d="M9 7h6M9 11h6M9 15h4M6 3v4h12V3"/>',
    target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 1v4m0 14v4M1 12h4m14 0h4"/>',
    spark: '<path d="m12 2 2 8 8 2-8 2-2 8-2-8-8-2 8-2Z"/>',
    plus: '<path d="M12 4v16M4 12h16"/>',
    arrow: '<path d="M3 12h17m-6-6 6 6-6 6"/>'
  };

  const ELEMENTS = {
    wind: { name: '风', color: '#75dfbd', pale: '#d6fff0' },
    fire: { name: '火', color: '#f47758', pale: '#ffe0cf' },
    water: { name: '水', color: '#59bce9', pale: '#d8f4ff' },
    earth: { name: '土', color: '#d5a464', pale: '#ffebc9' },
    light: { name: '光', color: '#ffe39a', pale: '#fff7d6' },
    dark: { name: '暗', color: '#ae91e8', pale: '#eee4ff' }
  };

  const RARITIES = {
    copper: { name: '铜', color: '#c88762' },
    silver: { name: '银', color: '#b9d2dc' },
    gold: { name: '金', color: '#f2ca77' }
  };

  const SKILLS = {
    swallow: { id: 'swallow', name: '燕返 · 疾风', cooldown: 6, desc: '向前方发动三段风刃，造成风属性伤害并缩短技能冷却。', icon: 'wind', delta: { atk: 0, hp: 0, crit: 0 } },
    skyCross: { id: 'skyCross', name: '苍穹十字', cooldown: 12, desc: '挥出十字斩，命中后提升全队连携值。', icon: 'sword', delta: { atk: 8, hp: 0, crit: 0 } },
    windDance: { id: 'windDance', name: '风神之舞', cooldown: 18, desc: '化身旋风持续切割敌人，期间获得霸体。', icon: 'feather', delta: { atk: 0, hp: 80, crit: 0 } },
    starFall: { id: 'starFall', name: '星落斩', cooldown: 24, desc: '召唤星辉斩击目标，弱点命中时伤害提升。', icon: 'spark', delta: { atk: 0, hp: 0, crit: 3 } },
    galeWing: { id: 'galeWing', name: '岚翼斩', cooldown: 10, desc: '以风翼掠过目标，造成两段伤害并回复少量生命。', icon: 'wind', delta: { atk: 12, hp: 120, crit: 0 } },
    galeStep: { id: 'galeStep', name: '风隙步', cooldown: 8, desc: '闪身至目标侧后方，下一次攻击必定暴击。', icon: 'dagger', delta: { atk: 4, hp: 0, crit: 5 } },
    tempest: { id: 'tempest', name: '苍岚阵', cooldown: 20, desc: '展开风暴领域，持续削弱敌人防御。', icon: 'target', delta: { atk: 16, hp: 0, crit: -2 } },
    rocSpear: { id: 'rocSpear', name: '炽龙贯枪', cooldown: 8, desc: '将火焰凝聚于枪尖，贯穿直线上的敌人。', icon: 'fire', delta: { atk: 10, hp: 0, crit: 0 } },
    shiaTide: { id: 'shiaTide', name: '潮汐法球', cooldown: 9, desc: '释放水灵法球，命中后留下治疗领域。', icon: 'water', delta: { atk: 6, hp: 160, crit: 0 } },
    baldoQuake: { id: 'baldoQuake', name: '裂地重击', cooldown: 14, desc: '重击地面，对周围敌人造成土属性伤害。', icon: 'earth', delta: { atk: 18, hp: 0, crit: 0 } },
    linShadow: { id: 'linShadow', name: '影缝', cooldown: 7, desc: '以双刀撕裂目标，暗属性伤害会叠加易伤。', icon: 'dark', delta: { atk: 9, hp: 0, crit: 2 } },
    violaRay: { id: 'violaRay', name: '星铳射击', cooldown: 7, desc: '连续发射光弹，远距离下伤害提升。', icon: 'light', delta: { atk: 11, hp: 0, crit: 1 } }
  };

  const SIGILS = {
    courage: { id: 'courage', name: '勇气徽印', trait: '攻击', level: 3, desc: '攻击力提升，同类徽印可叠加。', icon: 'attack', stats: { atk: 24, hp: 0, crit: 0 }, rarity: 'silver' },
    vitality: { id: 'vitality', name: '生机徽印', trait: '生命', level: 2, desc: '最大生命值提升，同类徽印可叠加。', icon: 'health', stats: { atk: 0, hp: 240, crit: 0 }, rarity: 'silver' },
    focus: { id: 'focus', name: '专注徽印', trait: '暴击', level: 2, desc: '暴击率提升，同类徽印可叠加。', icon: 'crit', stats: { atk: 0, hp: 0, crit: 4 }, rarity: 'gold' },
    guard: { id: 'guard', name: '守护徽印', trait: '防御', level: 2, desc: '防御力提升，同类徽印可叠加。', icon: 'defense', stats: { atk: 0, hp: 0, crit: 0 }, rarity: 'copper' },
    swift: { id: 'swift', name: '疾风徽印', trait: '技能', level: 1, desc: '技能冷却缩减，同类徽印可叠加。', icon: 'wind', stats: { atk: 8, hp: 0, crit: 1 }, rarity: 'gold' },
    fortitude: { id: 'fortitude', name: '不屈徽印', trait: '生命', level: 3, desc: '最大生命值提升，同类徽印可叠加。', icon: 'shield', stats: { atk: 0, hp: 360, crit: 0 }, rarity: 'gold' },
    precision: { id: 'precision', name: '鹰眼徽印', trait: '暴击', level: 3, desc: '暴击率提升，同类徽印可叠加。', icon: 'target', stats: { atk: 10, hp: 0, crit: 6 }, rarity: 'gold' }
  };
  SIGILS.fortitude.icon = 'defense';

  const CHARACTERS = [
    { id: 'elin', name: '艾琳', title: '晨星号的领航员', weapon: '单手剑', weaponIcon: 'sword', element: 'wind', level: 42, exp: 68, power: 3860, stats: { atk: 428, hp: 5680, def: 216, crit: 18 }, ultimate: '风神解放 · 天翔龙吟', weaponName: '逐风者 · 苍羽', weaponLevel: 42, skills: ['swallow', 'skyCross', 'windDance', 'starFall'], sigils: ['courage', 'vitality', 'focus', null] },
    { id: 'roc', name: '罗克', title: '赤焰枪骑士', weapon: '长枪', weaponIcon: 'spear', element: 'fire', level: 41, exp: 42, power: 3620, stats: { atk: 452, hp: 5240, def: 238, crit: 14 }, ultimate: '炽焰觉醒 · 龙穿枪', weaponName: '熔核长枪', weaponLevel: 41, skills: ['rocSpear', 'skyCross', 'tempest', 'starFall'], sigils: ['courage', 'guard', 'precision', null] },
    { id: 'shia', name: '希娅', title: '潮汐咏叹者', weapon: '法杖', weaponIcon: 'staff', element: 'water', level: 40, exp: 77, power: 3490, stats: { atk: 406, hp: 4920, def: 188, crit: 20 }, ultimate: '深海之歌 · 沧澜星落', weaponName: '潮鸣法杖', weaponLevel: 40, skills: ['shiaTide', 'windDance', 'skyCross', 'galeStep'], sigils: ['vitality', 'focus', 'swift', null] },
    { id: 'baldo', name: '巴尔多', title: '磐岩守卫', weapon: '大斧', weaponIcon: 'axe', element: 'earth', level: 40, exp: 31, power: 3410, stats: { atk: 438, hp: 6120, def: 286, crit: 10 }, ultimate: '山岳之怒 · 大地断罪', weaponName: '镇岳巨斧', weaponLevel: 40, skills: ['baldoQuake', 'starFall', 'tempest', 'galeWing'], sigils: ['fortitude', 'guard', 'courage', null] },
    { id: 'lin', name: '凛', title: '无声的影刃', weapon: '双刀', weaponIcon: 'dagger', element: 'dark', level: 39, exp: 56, power: 3350, stats: { atk: 470, hp: 4380, def: 172, crit: 26 }, ultimate: '月影断罪 · 无明闪', weaponName: '夜隼双刃', weaponLevel: 39, skills: ['linShadow', 'galeStep', 'windDance', 'skyCross'], sigils: ['precision', 'swift', 'courage', null] },
    { id: 'viola', name: '薇奥拉', title: '星光辉耀者', weapon: '双枪', weaponIcon: 'gun', element: 'light', level: 38, exp: 18, power: 3300, stats: { atk: 444, hp: 4560, def: 180, crit: 22 }, ultimate: '圣裁时刻 · 晨星弹幕', weaponName: '曙光双铳', weaponLevel: 38, skills: ['violaRay', 'galeStep', 'skyCross', 'starFall'], sigils: ['focus', 'precision', 'vitality', null] }
  ];

  const MISSIONS = {
    normal: [
      { id: 'n1', name: '群岛间的轻风', type: '运输护卫', location: '青岚群岛', power: 8200, time: '08:00', reward: '航行货币 · 铜宝箱', icon: 'ship', objective: '护送晨星号补给艇穿越青岚群岛，击退沿途风魔物。', rewards: ['◈ 8,400', '铜宝箱', '风之结晶 ×2'] },
      { id: 'n2', name: '失落的航标', type: '探索调查', location: '白鹭浅滩', power: 7600, time: '06:00', reward: '银宝箱 · 经验', icon: 'pin', objective: '修复三座废弃航标，并调查异常气流的来源。', rewards: ['◈ 6,800', '银宝箱', '航标零件 ×3'] },
      { id: 'n3', name: '云海邮差', type: '物资运送', location: '蒲公英航线', power: 7000, time: '05:00', reward: '铜宝箱 · 货币', icon: 'scroll', objective: '将晨星号的邮件与药品送往三座浮空村落。', rewards: ['◈ 5,600', '铜宝箱', '恢复药 ×4'] }
    ],
    hard: [
      { id: 'h1', name: '雷鸣之子的试炼', type: '首领讨伐', location: '雷鸣断崖', power: 11200, time: '12:00', reward: '银宝箱 · 雷之结晶', icon: 'mission', objective: '登上雷鸣断崖，平息盘旋于古代遗迹的雷云。', rewards: ['◈ 16,800', '银宝箱', '雷之结晶 ×3'] },
      { id: 'h2', name: '沉没图书馆', type: '遗迹探索', location: '书页浮岛', power: 10800, time: '10:00', reward: '银宝箱 · 技能手册', icon: 'book', objective: '深入被水淹没的图书馆，取回记载着天渊兽传说的书页。', rewards: ['◈ 14,200', '银宝箱', '古旧书页 ×5'] },
      { id: 'h3', name: '双岛的盟约', type: '连续战斗', location: '双子溪谷', power: 11600, time: '14:00', reward: '金宝箱 · 稀有徽印', icon: 'target', objective: '守护双子溪谷的契约仪式，抵御两波魔物袭击。', rewards: ['◈ 18,600', '金宝箱', '盟约徽印 ×1'] }
    ],
    extreme: [
      { id: 'e1', name: '熔炉之巅的咆哮', type: '首领讨伐', location: '火山岛 · 熔岩竞技场', power: 13800, time: '18:00', reward: '金宝箱 · 火核晶', icon: 'mission', objective: '登陆火山岛，在熔岩竞技场讨伐苏醒的天渊兽「焰冠龙 伊格瑞斯」。削弱它的力量，让群岛的平衡得以恢复。', boss: { name: '焰冠龙 伊格瑞斯', title: '天渊兽 · 火山霸主', element: 'fire', weakness: 'water', level: 48 }, rewards: ['◈ 32,000', '金宝箱', '火核晶 ×2', '极难徽印'] },
      { id: 'e2', name: '风暴眼的寂静', type: '限时挑战', location: '苍穹风眼', power: 13400, time: '15:00', reward: '金宝箱 · 风之羽', icon: 'wind', objective: '穿越永不停歇的风暴眼，在气流倒转前抵达核心。', rewards: ['◈ 28,400', '金宝箱', '风之羽 ×3'] },
      { id: 'e3', name: '岩心归还作战', type: '据点防卫', location: '地脉堡垒', power: 14100, time: '20:00', reward: '金宝箱 · 地脉石', icon: 'earth', objective: '夺回被魔物占据的地脉堡垒，保护岩心不被破坏。', rewards: ['◈ 35,200', '金宝箱', '地脉石 ×2'] }
    ],
    legendary: [
      { id: 'l1', name: '云海之下的大地', type: '传说探索', location: '未知空域 · 天渊', power: 18000, time: '30:00', reward: '金宝箱 · 星图', icon: 'star', objective: '追随晨星之光前往从未被标注的空域，寻找云海之下的真相。', rewards: ['金宝箱', '失落星图', '◈ 88,000'] },
      { id: 'l2', name: '群星归位之夜', type: '终局仪式', location: '星环遗迹', power: 17600, time: '28:00', reward: '金宝箱 · 星核', icon: 'spark', objective: '在星环遗迹重启古老的导航仪式，让偏离的群星重新归位。', rewards: ['金宝箱', '星核 ×1', '◈ 76,000'] },
      { id: 'l3', name: '晨星号的最后一程', type: '史诗远征', location: '边界群岛', power: 19000, time: '35:00', reward: '金宝箱 · 王印', icon: 'ship', objective: '驾驶晨星号穿越边界群岛，开启通往新世界的航路。', rewards: ['金宝箱', '空行者王印', '◈ 96,000'] }
    ]
  };

  const ITEMS = [
    { id: 'fireCore', name: '火核晶', rarity: 'gold', icon: 'crystal', qty: 2, desc: '封存着火山脉动的稀有结晶' },
    { id: 'sigil', name: '极难徽印', rarity: 'gold', icon: 'badge', qty: 1, desc: '唯有强者才能铭刻的特性' },
    { id: 'potion', name: '星辉恢复药', rarity: 'silver', icon: 'potion', qty: 3, desc: '恢复全队生命与异常状态' },
    { id: 'coin', name: '航行货币', rarity: 'copper', icon: 'star', qty: 32000, desc: '晨星号专用的通行货币' }
  ];

  const STORY = [
    { speaker: '艾琳', role: '晨星号 · 领航员', initial: '艾', text: '看到了！云层的尽头——那座岛，还在发光。[[天渊兽|沉眠于群岛深处的远古巨兽。它们的苏醒会让浮空岛失去平衡。]]一定又发生了什么。' },
    { speaker: '罗克', role: '晨星号 · 枪骑士', initial: '罗', text: '火山岛的方向吗……那股热浪，连甲板都能感觉到。[[空行者|驾驶飞空艇往来群岛、接受委托并讨伐魔物的人。]]可不会坐视不管。' },
    { speaker: '希娅', role: '晨星号 · 咏叹者', initial: '希', text: '晨星号，准备转向。水之流会为我们指引航路——但在那之前，先把大家召集到舰桥吧。' },
    { speaker: '艾琳', role: '晨星号 · 领航员', initial: '艾', text: '嗯。目的地：火山岛，熔岩竞技场。我们的任务，是重新点亮群岛的星空。' }
  ];

  window.GAME_DATA = { ICONS, ELEMENTS, RARITIES, SKILLS, SIGILS, CHARACTERS, MISSIONS, ITEMS, STORY };
})();
