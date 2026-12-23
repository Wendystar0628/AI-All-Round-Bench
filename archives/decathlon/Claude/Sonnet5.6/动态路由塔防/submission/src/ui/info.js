// Text shared by the deploy bar tooltips, the inspector and the codex, all
// generated from the simulation tables so the numbers never drift.
import { ECON, TOWERS, ENEMIES, ITEMS } from '../sim/data.js';

export function towerStats(type, level = 1, branch = null) {
  const def = TOWERS[type];
  if (level < 2) return def;
  return { ...def, ...(branch ? def.branches[branch] : def.upgrade), name: def.name, cost: def.cost };
}

const n1 = (v) => (Math.round(v * 10) / 10).toString();

export function statRows(type, level = 1, branch = null) {
  const s = towerStats(type, level, branch);
  const rows = [['耐久', s.hp]];
  if (type === 'firewall') {
    rows.push(['阻挡容量', s.block], ['还击伤害', s.dmg], ['还击间隔', `${s.interval}s`]);
    if (s.reflect) rows.push(['反弹伤害', `${Math.round(s.reflect * 100)}%`]);
  } else if (type === 'honeypot') {
    rows.push(['引诱半径', `${s.lureRadius} 格`], ['引诱上限', s.lureCap], ['技能冷却', `${s.skill.cd}s`]);
    if (s.tag) rows.push(['标记增伤', '+50%']);
    if (s.trapDps) rows.push(['诱捕伤害', `${s.trapDps}/s`]);
  } else if (type === 'gate') {
    rows.push(['攻击', '无']);
    if (s.failClosed) rows.push(['失效闭锁', `${s.failClosed}s`]);
  } else if (type === 'interceptor') {
    rows.push(['射程', `${s.len} 格`], ['射界宽度', `${n1(s.halfW * 2)} 格`], ['单发伤害', s.dmg], ['射击间隔', `${s.interval}s`]);
    if (s.slow) rows.push(['限速', `${Math.round(s.slow * 100)}%`]);
    if (branch === 'pierce') rows.push(['贯穿', '整条射线']);
  } else if (type === 'sandbox') {
    rows.push(['检测半径', `${s.radius} 格`], ['范围伤害', s.dmg], ['引爆间隔', `${s.interval}s`]);
    if (s.stripShield) rows.push(['对护盾', `×${s.stripShield}`]);
  } else if (type === 'repair') {
    rows.push(['修复半径', `${s.radius} 格`], ['修复速度', `${s.heal}/s`], ['同时目标', s.targets], ['护盾量', s.skill.shield]);
  }
  return rows;
}

export function placesText(type) {
  const p = TOWERS[type].places;
  if (p.includes('platform')) return '设备平台';
  if (p.length === 1) return '交换节点';
  return p.includes('node') ? '链路 / 交换节点' : '链路';
}

export function enemyRows(type) {
  const d = ENEMIES[type];
  const speed = d.speed >= 0.8 ? '快' : d.speed >= 0.55 ? '中' : '慢';
  const rows = [['基础耐久', d.hp], ['移动速度', speed], ['突破损失', `-${d.leak}`]];
  if (d.weight) rows.push(['占用阻挡', d.weight]); else rows.push(['移动方式', '飞行']);
  if (d.melee) rows.push(['近战伤害', d.melee.dmg]);
  if (d.ranged) rows.push(['远程射程', `${d.ranged.range} 格`], ['远程伤害', d.ranged.dmg]);
  if (d.slam) rows.push(['节点重击', d.slam.dmg]);
  if (d.shield) rows.push(['护壳强度', d.shield.amount]);
  if (d.payload) rows.push(['载荷伤害', d.payload.dmg]);
  rows.push(['击杀算力', d.bounty]);
  if (d.intel) rows.push(['击杀情报', d.intel]);
  return rows;
}

export const COUNTERS = {
  worm: '沙箱的范围引爆最划算；尽量别让它先穿过直通节点。',
  flood: '节点上的塔要有修复进程照看；贯穿磁轨与集火能在它撞开节点前解决它。',
  trojan: '用沙箱、旧链路或阻挡让它现形；未现形时别用范围伤害在塔堆里收掉它。',
  ransom: '蜜罐会优先吸引加密锁且不会被加密；拦截器射程比它远。',
  hotspot: '只有拦截器能打到。朝空中通道摆放拦截器。',
  packer: '深度脱壳沙箱对护盾三倍伤害；贯穿磁轨可以越过前排打到它。',
  boss_wankui: '洪峰只冲击被隔离的节点：提前备好冗余切换，或在预警时拆掉节点塔。',
  boss_mirage: '黑洞会逼各入口改道，两座数据中心都要留防线；风暴会剥掉护盾。',
  boss_shadow: '潜伏期在它路线上放沙箱或协议降级；锁死段出现后把修复进程和火力挪向新路线。',
};

export const ROLE_GROUPS = [
  { name: '阻断设备', code: 'BLOCK', towers: ['firewall', 'honeypot', 'gate'] },
  { name: '平台设备', code: 'PLATFORM', towers: ['interceptor', 'sandbox', 'repair'] },
];

export const itemCost = (id) => ITEMS[id].cost;
export const refundOf = (tw) => Math.floor(tw.invested * ECON.refund);
