// 全部文案与数值

export const WEAPON = { sword: '单手剑', spear: '长枪', staff: '法杖', axe: '大斧', twin: '双刀', guns: '双枪' };

// 技能：n 名称, ic 图标, cd 冷却, d 说明, b 装备时的属性加成, mv 倍率（战斗用）, hits 段数
const sk = (id, n, ic, cd, d, b, mv = 1, hits = 3, kind = 'atk') => ({ id, n, ic, cd, d, b, mv, hits, kind });
export const SKILLS = {
  ai1: sk('ai1', '疾风突刺', 'sk_thrust', 8, '突进直刺。命中后自身攻击提升 15%，持续 10 秒。', { atk: 96, crit: 2 }, 1.5, 3),
  ai2: sk('ai2', '旋羽斩', 'sk_spin', 12, '旋身斩出羽状风刃，连续命中 6 次，末击必定暴击。', { crit: 5, cdmg: 8 }, 1.9, 6),
  ai3: sk('ai3', '苍空坠', 'sk_fall', 16, '跃入高空，借风势直坠劈下，大幅削减首领的模式槽。', { brk: 34, atk: 40 }, 2.6, 2),
  ai4: sk('ai4', '鼓翼之风', 'sk_wings', 28, '唤来顺风：全队攻击提升，奥义槽充能 10%。', { og: 14, hp: 600 }, .8, 1, 'buff'),
  ai5: sk('ai5', '真空刃', 'sk_vacuum', 9, '接连射出两道真空刃，可以从远处命中弱点。', { atk: 138, hp: -900 }, 1.4, 2),
  ai6: sk('ai6', '燕返', 'sk_swallow', 10, '闪避的瞬间反身斩击。完美闪避时，冷却立即结束。', { atk: 62, crit: 9, cdmg: 14, hp: -1200, brk: -6 }, 2.0, 2),
  ai7: sk('ai7', '风障', 'sk_gale', 22, '展开风壁抵挡弹幕，期间全队受到的伤害降低 30%。', { hp: 2600, brk: 8 }, .6, 1, 'guard'),
  ai8: sk('ai8', '拂晓微风', 'sk_breeze', 30, '恢复全队生命，并解除一种异常状态。', { hp: 1800, og: 8, atk: -60 }, .4, 1, 'heal'),
  lk1: sk('lk1', '炎枪突贯', 'sk_lance', 9, '枪尖燃起烈焰贯穿敌阵，留下灼烧地面。', { atk: 120 }, 1.7, 4),
  lk2: sk('lk2', '燎原回旋', 'sk_wheel', 13, '长枪画圆，火环向外扩散，命中 8 次。', { crit: 4, og: 5 }, 1.8, 8),
  lk3: sk('lk3', '陨火投枪', 'sk_meteor', 18, '掷出燃烧的长枪，落点爆炸并削减模式槽。', { brk: 40 }, 2.7, 1),
  lk4: sk('lk4', '战吼·燃', 'sk_roar', 26, '激昂的吼声点燃斗志，全队暴击率提升 10%。', { crit: 6, hp: 500 }, .5, 1, 'buff'),
  lk5: sk('lk5', '灼痕印', 'sk_brand', 14, '烙下灼痕，8 秒内目标受到的伤害提升。', { atk: 70, cdmg: 10 }, 1.1, 1),
  lk6: sk('lk6', '赤龙升', 'sk_dragon', 20, '以枪势引出火龙冲天而起。', { atk: 150, hp: -1000 }, 2.9, 3),
  xy1: sk('xy1', '冰棱齐射', 'sk_ice', 10, '齐射三枚冰棱，对火属性造成弱点伤害。', { atk: 104, crit: 3 }, 1.7, 3),
  xy2: sk('xy2', '治愈之雨', 'sk_rain', 24, '降下治愈之雨，持续恢复全队生命。', { hp: 1600 }, .4, 1, 'heal'),
  xy3: sk('xy3', '水镜护幕', 'sk_veil', 20, '为全队展开水镜，抵消一次重击。', { hp: 2200 }, .3, 1, 'guard'),
  xy4: sk('xy4', '怒潮', 'sk_wave', 18, '唤来巨浪拍击前方，命中 5 次。', { atk: 90, brk: 22 }, 2.4, 5),
  xy5: sk('xy5', '霜缚', 'sk_frost', 22, '冻结目标的动作，延后其下一次攻击。', { brk: 30, og: 4 }, 1.0, 1),
  xy6: sk('xy6', '潮汐祷言', 'sk_tide', 28, '祈求潮汐，全队技能冷却缩短 3 秒。', { og: 16 }, .3, 1, 'buff'),
  br1: sk('br1', '裂地击', 'sk_quake', 12, '巨斧劈开地面，岩刺向前推进。', { atk: 110, brk: 18 }, 2.0, 4),
  br2: sk('br2', '岩铠', 'sk_armor', 24, '岩石覆身，防御提升，不会被击退。', { hp: 3000 }, .2, 1, 'guard'),
  br3: sk('br3', '挑衅怒吼', 'sk_taunt', 18, '把首领的注意力引向自己。', { hp: 1800, atk: 30 }, .3, 1, 'buff'),
  br4: sk('br4', '山崩', 'sk_boulder', 20, '击碎岩块，落石大幅削减模式槽。', { brk: 46 }, 2.8, 3),
  br5: sk('br5', '震荡波', 'sk_shock', 14, '以斧柄顿地，震开周围的敌人。', { brk: 28, hp: 800 }, 1.5, 2),
  br6: sk('br6', '磐石之柱', 'sk_pillar', 26, '升起岩柱，为队友遮挡吐息。', { hp: 2400, og: 5 }, .8, 1, 'guard'),
  ln1: sk('ln1', '影切', 'sk_shadow', 7, '双刀交错，斩击两次。', { atk: 88, crit: 4 }, 1.4, 2),
  ln2: sk('ln2', '残月乱舞', 'sk_moon', 15, '月光般的连斩，命中 9 次。', { crit: 8, cdmg: 12 }, 2.3, 9),
  ln3: sk('ln3', '噬魂', 'sk_soul', 18, '吸取目标的生命转化为自身恢复。', { hp: 1400, atk: 50 }, 1.6, 2),
  ln4: sk('ln4', '匿影', 'sk_eye', 20, '隐去身形，下一次攻击必定暴击。', { cdmg: 24 }, .4, 1, 'buff'),
  ln5: sk('ln5', '千刃', 'sk_fan', 13, '掷出扇形飞刃，覆盖前方。', { atk: 112 }, 1.7, 5),
  ln6: sk('ln6', '黄泉步', 'sk_ghost', 9, '瞬移至目标身后，奥义槽小幅充能。', { og: 12, hp: -500 }, 1.0, 1),
  wl1: sk('wl1', '曙光连射', 'sk_shots', 8, '双枪齐射，命中 8 次。', { atk: 92, crit: 3 }, 1.6, 8),
  wl2: sk('wl2', '棱镜弹', 'sk_prism', 14, '子弹折射成三道光束。', { atk: 80, cdmg: 10 }, 1.9, 3),
  wl3: sk('wl3', '圣痕标记', 'sk_mark', 16, '标记目标，全队对其暴击率提升。', { crit: 7 }, .6, 1, 'buff'),
  wl4: sk('wl4', '天光炮', 'sk_beam', 24, '蓄力射出贯穿战场的光柱。', { atk: 160, og: -4 }, 3.0, 1),
  wl5: sk('wl5', '闪光弹', 'sk_flash', 20, '强光使敌人短暂停止动作。', { brk: 36 }, .8, 1),
  wl6: sk('wl6', '星屑步', 'sk_dust', 10, '滑步闪避，并在身后留下星屑陷阱。', { crit: 4, hp: 600 }, 1.1, 2),
};

// 徽印特性：每级提供的属性
export const TRAITS = {
  atk: { n: '攻击', ic: 'tr_atk', c: '#ff5a3c', per: { atk: 26 }, cap: 30, d: '攻击力提升' },
  crit: { n: '会心', ic: 'tr_crit', c: '#ff9d1c', per: { crit: .8 }, cap: 30, d: '暴击率提升' },
  hp: { n: '活力', ic: 'tr_hp', c: '#ff5f8f', per: { hp: 210 }, cap: 30, d: '生命上限提升' },
  ougi: { n: '奥义精通', ic: 'tr_ougi', c: '#ff6a2a', per: { og: 1.6 }, cap: 30, d: '奥义槽充能加快' },
  weak: { n: '弱点特攻', ic: 'tr_weak', c: '#1d86ff', per: { cdmg: 2.2 }, cap: 30, d: '对弱点属性的伤害提升' },
  link: { n: '连携之心', ic: 'tr_link', c: '#10b981', per: { og: .8, atk: 9 }, cap: 15, d: '连携值上升加快' },
  break: { n: '破甲', ic: 'tr_break', c: '#c47e28', per: { brk: 3.4 }, cap: 30, d: '对模式槽的削减提升' },
  cd: { n: '迅捷', ic: 'tr_cd', c: '#1fb6d8', per: { og: .5, crit: .3 }, cap: 15, d: '技能冷却缩短' },
  dodge: { n: '羽步', ic: 'tr_dodge', c: '#4fb0ff', per: { hp: 90, crit: .25 }, cap: 15, d: '闪避后的无敌时间延长' },
  drain: { n: '吸收', ic: 'tr_drain', c: '#d0386a', per: { hp: 120, atk: 6 }, cap: 15, d: '造成伤害时恢复生命' },
  guard: { n: '坚守', ic: 'tr_guard', c: '#5f7398', per: { hp: 260 }, cap: 30, d: '受到的伤害降低' },
  combo: { n: '追击', ic: 'tr_combo', c: '#7a3cf0', per: { atk: 15, brk: .8 }, cap: 30, d: '普通攻击有几率追加一击' },
};
const sg = (t, lv, r) => ({ t, lv, r });

const base = (atk, hp, crit, cdmg, brk, og) => ({ atk, hp, crit, cdmg, brk, og });
export const CHARS = {
  ailin: { id: 'ailin', n: '艾琳', en: 'EIRENE', wp: 'sword', el: 'wind', lv: 58, exp: [18420, 24600], base: base(2210, 21400, 22, 50, 62, 78), weapon: { n: '晨风之誓', lv: 45, max: 50, atk: 512, d: '剑脊里封着一缕从不停歇的晨风。' }, sk: ['ai1', 'ai2', 'ai3', 'ai4'], pool: ['ai1', 'ai2', 'ai3', 'ai4', 'ai5', 'ai6', 'ai7', 'ai8'], sg: [sg('atk', 7, 1), sg('crit', 6, 1), sg('atk', 5, 0), sg('ougi', 8, 2), sg('link', 6, 1), sg('hp', 4, 0)], ougi: { n: '天穹裂风', en: 'SKYREND GALE' } },
  luoke: { id: 'luoke', n: '罗克', en: 'ROCK', wp: 'spear', el: 'fire', lv: 57, exp: [9860, 23800], base: base(2320, 22600, 19, 48, 74, 66), weapon: { n: '赤鳞', lv: 44, max: 50, atk: 530, d: '据说枪刃是用旧日火龙的鳞片磨成的。' }, sk: ['lk1', 'lk2', 'lk3', 'lk4'], pool: ['lk1', 'lk2', 'lk3', 'lk4', 'lk5', 'lk6'], sg: [sg('atk', 8, 2), sg('break', 6, 1), sg('combo', 5, 0), sg('atk', 4, 0), sg('crit', 5, 1), sg('hp', 5, 0)], ougi: { n: '焚天龙枪', en: 'DRAGON OF CINDERS' } },
  xiya: { id: 'xiya', n: '希娅', en: 'CIA', wp: 'staff', el: 'water', lv: 58, exp: [21040, 24600], base: base(2140, 19800, 18, 52, 48, 92), weapon: { n: '潮音杖', lv: 45, max: 50, atk: 498, d: '贴近耳边，能听见云海的潮声。' }, sk: ['xy1', 'xy2', 'xy4', 'xy5'], pool: ['xy1', 'xy2', 'xy3', 'xy4', 'xy5', 'xy6'], sg: [sg('weak', 8, 2), sg('ougi', 6, 1), sg('cd', 5, 1), sg('hp', 6, 0), sg('weak', 4, 0), sg('drain', 3, 0)], ougi: { n: '沧海月华', en: 'MOONLIT ABYSS' } },
  baerduo: { id: 'baerduo', n: '巴尔多', en: 'BALDO', wp: 'axe', el: 'earth', lv: 59, exp: [4180, 25400], base: base(2260, 27800, 12, 44, 104, 58), weapon: { n: '断岳', lv: 46, max: 50, atk: 548, d: '一斧下去，山也要让路。' }, sk: ['br1', 'br2', 'br4', 'br5'], pool: ['br1', 'br2', 'br3', 'br4', 'br5', 'br6'], sg: [sg('break', 9, 2), sg('guard', 7, 1), sg('hp', 6, 0), sg('atk', 5, 0), sg('break', 4, 0), sg('combo', 4, 0)], ougi: { n: '崩岳断空', en: 'CRAG SUNDER' } },
  lin: { id: 'lin', n: '凛', en: 'RIN', wp: 'twin', el: 'dark', lv: 55, exp: [12300, 22200], base: base(2180, 18600, 26, 58, 50, 72), weapon: { n: '宵与晓', lv: 42, max: 50, atk: 486, d: '一把属于夜晚，一把属于黎明。' }, sk: ['ln1', 'ln2', 'ln4', 'ln6'], pool: ['ln1', 'ln2', 'ln3', 'ln4', 'ln5', 'ln6'], sg: [sg('crit', 7, 1), sg('dodge', 6, 1), sg('atk', 5, 0), sg('crit', 4, 0), sg('drain', 4, 0), sg('combo', 5, 0)], ougi: { n: '无明千华', en: 'THOUSAND LIGHTLESS PETALS' } },
  weiaola: { id: 'weiaola', n: '薇奥拉', en: 'VIOLA', wp: 'guns', el: 'light', lv: 49, exp: [7720, 18800], base: base(1840, 16200, 20, 46, 40, 64), weapon: { n: '双曜', lv: 36, max: 50, atk: 404, d: '日与月各执一枪，从不走火。' }, sk: ['wl1', 'wl2', 'wl3', 'wl5'], pool: ['wl1', 'wl2', 'wl3', 'wl4', 'wl5', 'wl6'], sg: [sg('crit', 4, 0), sg('atk', 4, 0), sg('ougi', 4, 0), sg('cd', 4, 0), sg('hp', 3, 0), sg('dodge', 3, 0)], ougi: { n: '晨曦终奏', en: 'DAYBREAK FINALE' } },
};
export const ROSTER = ['ailin', 'luoke', 'xiya', 'baerduo', 'lin', 'weiaola'];

// 徽印背包（可镶嵌的备选）
export const BAG = [sg('crit', 9, 2), sg('atk', 9, 2), sg('weak', 7, 1), sg('break', 7, 1), sg('cd', 6, 1), sg('combo', 7, 1), sg('ougi', 5, 1), sg('dodge', 5, 0), sg('guard', 6, 0), sg('drain', 5, 0)];

export const STATS = [
  { k: 'atk', n: '攻击', f: v => v }, { k: 'hp', n: '生命', f: v => v }, { k: 'crit', n: '暴击率', u: '%' }, { k: 'cdmg', n: '暴击伤害', u: '%' }, { k: 'brk', n: '模式削减', u: '' }, { k: 'og', n: '奥义充能', u: '%' },
];
export function statsOf(ch, skills = ch.sk, sigils = ch.sg) {
  const s = { ...ch.base }; s.atk += ch.weapon.atk;
  for (const id of skills) { const b = SKILLS[id].b; for (const k in b) s[k] += b[k]; }
  for (const q of sigils) { if (!q) continue; const p = TRAITS[q.t].per; for (const k in p) s[k] += p[k] * q.lv; }
  for (const k in s) s[k] = Math.round(s[k]);
  s.power = Math.round(s.atk * 2.15 + s.hp * .11 + s.crit * 24 + s.cdmg * 7 + s.brk * 6 + s.og * 8);
  return s;
}
export function traitSum(sigils) { const m = new Map(); for (const q of sigils) if (q) m.set(q.t, (m.get(q.t) || 0) + q.lv); return [...m].map(([t, lv]) => ({ t, lv: Math.min(lv, TRAITS[t].cap), cap: TRAITS[t].cap })).sort((a, b) => b.lv - a.lv); }

// ---------- 道具 ----------
const it = (n, ic, c, r) => ({ n, ic, c, r });
export const ITEMS = {
  coin: it('晶币', 'it_coin', '#ffc53a', 0), feather: it('经验之羽', 'it_feather', '#6fb8ff', 0), ore: it('赤铁矿石', 'it_ore', '#e08258', 0), stone: it('浮石碎片', 'it_stone', '#7fd0c8', 0), potion: it('恢复药剂', 'it_potion', '#ff6f86', 0),
  horn: it('炎龙角片', 'it_horn', '#ff9a4d', 1), fang: it('灼热爪牙', 'it_fang', '#ffd7a0', 1), scroll: it('技能秘卷', 'it_scroll', '#f1d7a4', 1), sigil1: it('徽印·会心', 'it_sigil', '#ff9d1c', 1), sigil2: it('徽印·弱点特攻', 'it_sigil', '#3f9bff', 2),
  core: it('熔核结晶', 'it_core', '#ff6a3c', 2), scale: it('焰冠逆鳞', 'it_scale', '#ff4a2a', 2), star: it('晨星之证', 'it_star', '#ffd65a', 2),
};

// ---------- 任务 ----------
export const QTYPE = { boss: '首领讨伐', hunt: '讨伐', escort: '护送', explore: '探索', gather: '采集', defend: '防卫' };
const Q = (n, ty, place, pw, goal, rw, boss) => ({ n, ty, place, pw, goal, rw, boss });
const IGRIS = { n: '焰冠龙 伊格瑞斯', kind: '天渊兽', el: 'fire', weak: 'water', lv: 60 };
export const QUESTS = [
  [
    Q('风车镇的早班货运', 'escort', '微风岛 · 风车镇', 12000, '护送货运艇抵达北岸码头，途中击退拦路的魔物。', [['coin', 3200], ['feather', 4], ['potion', 2]]),
    Q('浮石采集日', 'gather', '苔原浮岛', 14500, '在退潮之前，采集 20 份浮石碎片。', [['stone', 12], ['coin', 2800], ['ore', 6]]),
    Q('走失的信使', 'explore', '雾隐列岛', 16000, '在浓雾中找到失联的信使，并把信带回来。', [['feather', 6], ['coin', 3600], ['scroll', 1]]),
    Q('果园里的不速之客', 'hunt', '蜜橘岛', 18000, '驱逐闯进果园的魔物，保护今年的收成。', [['potion', 5], ['coin', 4100], ['fang', 1]]),
    Q('灯塔守夜', 'defend', '白崖灯塔', 21000, '守住灯塔直到天亮，别让灯火熄灭。', [['feather', 8], ['sigil1', 1], ['coin', 4600]]),
  ],
  [
    Q('沉船湾的回声', 'explore', '沉船湾', 28000, '潜入旧飞空艇残骸，取回航海日志。', [['scroll', 2], ['stone', 10], ['coin', 7200]]),
    Q('云鲸迁徙线', 'escort', '东方航道', 31000, '护送研究船跟随云鲸群穿越气流带。', [['feather', 12], ['coin', 8400], ['sigil1', 1]]),
    Q('裂谷晶脉', 'gather', '断层裂谷', 33500, '在落石间隙中采集晶脉，注意头顶。', [['ore', 14], ['core', 1], ['coin', 6800]]),
    Q('断桥防线', 'defend', '双子岛大桥', 36000, '在桥面修复完成之前，挡住三波进攻。', [['fang', 3], ['potion', 6], ['coin', 9000]]),
    Q('雷鸣巢穴', 'hunt', '雷云浮礁', 40000, '清除盘踞在雷云里的魔物巢穴。', [['horn', 2], ['scroll', 1], ['coin', 9600]]),
  ],
  [
    Q('倒悬神殿', 'explore', '倒悬岛', 44000, '神殿的地板在头顶。找到通往内殿的路。', [['scroll', 3], ['sigil1', 1], ['coin', 14000]]),
    Q('黑曜石收割', 'gather', '火山岛 · 外缘', 45000, '在熔岩涨潮前运出 8 车黑曜石。', [['ore', 24], ['core', 1], ['coin', 13200]]),
    Q('熔炉之巅的咆哮', 'boss', '火山岛 · 熔岩竞技场', 47000, '天渊兽在火山岛苏醒。登上熔岩竞技场，\n讨伐「焰冠龙 伊格瑞斯」，阻止岛屿沉入云海。', [['scale', 1], ['core', 2], ['sigil2', 1], ['horn', 3], ['coin', 18000]], IGRIS),
    Q('灰烬航道', 'escort', '火山岛 · 上风口', 48500, '护送撤离船队穿过火山灰云。', [['fang', 4], ['feather', 20], ['coin', 15600]]),
    Q('风暴眼驻守', 'defend', '风暴眼观测站', 51000, '在观测站收集完数据之前守住塔基。', [['star', 1], ['potion', 10], ['coin', 16400]]),
  ],
  [
    Q('无光之域', 'hunt', '极夜岛', 72000, '在完全的黑暗里，讨伐循声而来的魔物群。', [['star', 1], ['scroll', 5], ['coin', 26000]]),
    Q('守望最后的灯', 'defend', '世界尽头灯塔', 75000, '最后一座灯塔。只要灯还亮着，就有人能回来。', [['star', 2], ['feather', 40], ['coin', 28000]]),
    Q('焰冠再临', 'boss', '火山岛 · 炉心', 78000, '炉心深处再次传来咆哮。讨伐觉醒的「焰冠龙 伊格瑞斯」。', [['scale', 2], ['star', 1], ['sigil2', 2], ['core', 3], ['coin', 36000]], { ...IGRIS, lv: 80 }),
    Q('云海之下', 'explore', '坐标不明', 88000, '下潜到从未有人抵达的深度，确认那片大地是否存在。', [['star', 3], ['stone', 60], ['coin', 50000]]),
  ],
];

// ---------- 剧情 ----------
export const TERMS = {
  天渊兽: { en: 'ABYSSAL BEAST', kind: '生物', ic: 'ignis', d: '沉睡在群岛深处的远古巨兽。每一头都与一座岛屿的浮力相连，它们一旦苏醒，岛屿的平衡就会崩坏。' },
  空行者: { en: 'SKYFARER', kind: '职业', ic: 'escort', d: '驾驶飞空艇往来于群岛之间，接受委托、讨伐魔物的人。成为空行者不需要资格，只需要一艘船，和不怕高的心。' },
  浮石: { en: 'LEVISTONE', kind: '矿物', ic: 'it_stone', d: '让岛屿漂浮在空中的矿石。离开地脉后会慢慢失去浮力，飞空艇的龙骨也由它制成。' },
  云海: { en: 'SEA OF CLOUDS', kind: '地理', ic: 'sk_wave', d: '群岛之下无边无际的云层。沉下去的东西从未回来过，所以也没有人知道云海之下是什么。' },
  晨星号: { en: 'THE MORNINGSTAR', kind: '飞空艇', ic: 'ui_ship', d: '艾琳一行人的飞空艇，四面主帆分别由四名船员掌管。船首像是一颗八芒星。' },
  飞空艇: { en: 'AIRSHIP', kind: '交通', ic: 'escort', d: '以浮石为龙骨、以帆受风的船。岛与岛之间唯一的往来方式。' },
};
export const STORY = {
  ch3: {
    where: '晨星号 · 前甲板', when: '清晨', sky: 'morning',
    lines: [
      ['ailin', '……风向变了。[云海]在往上涌，像是底下有什么东西翻了个身。'],
      ['luoke', '是[天渊兽]。这个月里醒来的第四头。再这么下去，整片群岛都要跟着往下沉。'],
      ['xiya', '火山岛的[浮石]已经开始失去浮力了。岛一旦沉进云海，就再也不会回来。'],
      ['baerduo', '哈，委托书都送到柜台了。「焰冠龙」，光听名字就够烫手的。'],
      ['ailin', '那就去会会它。我们是[空行者]，哪有绕开风暴走的道理？'],
      ['xiya', '艾琳，你还在找那个传说吗？云海之下的，那片大地。'],
      ['ailin', '嗯。每打倒一头天渊兽，云海就会裂开一道缝。总有一天，我要亲眼看看底下有什么。'],
      ['luoke', '那还等什么。[晨星号]，满帆，出航！'],
    ],
    card: { no: '第三章', num: '3', en: 'CHAPTER THREE', t: '熔炉之巅', sub: 'The Crown of the Furnace' }, next: 'quest',
  },
  ch1: {
    where: '晨星号 · 船坞', when: '初次出航的早晨', sky: 'dawn',
    lines: [
      ['ailin', '听得见吗？帆索绷紧的声音。……今天的风，很适合出发。'],
      ['baerduo', '第一次开[飞空艇]，口气倒是不小。左舷！先把左舷的帆收一收！'],
      ['luoke', '别担心。要是真掉进[云海]，你那份早餐我会替你吃掉。'],
      ['ailin', '才不会掉下去。从今天起，我们就是[空行者]了。'],
    ],
    card: { no: '第一章', num: '1', en: 'CHAPTER ONE', t: '晨星启航', sub: 'The Morningstar Sets Sail' }, next: 'quest',
  },
};

// ---------- 战斗 ----------
export const BOSS = { n: '焰冠龙 伊格瑞斯', n1: '焰冠龙', n2: '伊格瑞斯', kind: '天渊兽', title: '以烈焰加冕之王', en: 'IGRIS, THE FLAMECROWNED', lv: 60, el: 'fire', weak: 'water', layers: 8, hp: 24000000 };
export const FINISH = {
  wind: { n: '长风破云', en: 'GRAND TEMPEST' }, fire: { n: '赤日焚空', en: 'CRIMSON ZENITH' }, water: { n: '沧溟倒悬', en: 'INVERTED TIDE' },
  earth: { n: '群岳镇渊', en: 'MOUNTAINS DESCEND' }, light: { n: '晨星普照', en: 'MORNINGSTAR REIGN' }, dark: { n: '永夜归渊', en: 'ENDLESS ECLIPSE' },
};
