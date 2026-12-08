// 塔、敌人、道具、状态、地形的数值与说明
import { MAP_DEFS } from './maps.js';

export const TOWERS = {
  firewall: {
    name: '防火墙', role: '阻挡', place: ['link', 'node'], cost: 40, nodeIntel: 1, hp: 420, block: 2, dmg: 14, rate: 0.9,
    up: { cost: 55, hp: 680, block: 3, dmg: 22 }, color: '#5cf2ff', icon: 'fw',
    desc: '承受近战攻击，在链路上拦住有限数量的敌人并还击；超过阻挡容量的敌人继续前进。部署在交换节点上会隔离节点，并拦截相邻链路上的敌人。',
    up2: '2 级「状态检测墙」：耐久 680，阻挡容量 3，同时还击所有被拦住的敌人。',
  },
  honeypot: {
    name: '蜜罐', role: '诱敌阻挡', place: ['link'], cost: 30, hp: 240, block: 1, lure: 2.6, color: '#ffc94a', icon: 'hp',
    skill: { name: '诱捕', cd: 18, dur: 4, desc: '困住正被诱来或被它拦住的敌人 4 秒，期间它们不能移动和攻击。' },
    branches: {
      A: { name: '镜像蜜网', intel: 1, cost: 45, desc: '诱敌半径 3.6、阻挡容量 3、耐久 380；诱捕范围扩大到整片诱敌区。' },
      B: { name: '溯源反制', intel: 1, cost: 45, desc: '把受到伤害的 50% 反弹给攻击者；被诱捕的敌人被标记，受到的伤害 +35%，木马显形。' },
    },
    desc: '用伪造应答吸引诱敌半径内会攻击塔的地面敌人离开路线来攻击它，替其他塔承担攻击；耐久较低，不攻击，但不会被加密。勒索者会优先攻击蜜罐。',
  },
  gate: {
    name: '网闸', role: '隔离', place: ['node'], cost: 25, nodeIntel: 1, hp: 760, color: '#7aa8ff', icon: 'gt',
    up: { cost: 40, hp: 1150, armor: 0.3 }, desc: '低成本隔离交换节点，耐久较高，不攻击。用来控制道路，仍会被敌人攻击和破坏；被摧毁或撤下后节点旁路直通。',
    up2: '2 级「单向网闸」：耐久 1150，受到的伤害 -30%；3 秒未受攻击后每秒自动恢复 14 点耐久，适合长期守住隔离点。',
  },
  interceptor: {
    name: '拦截器', role: '远程', place: ['plat'], cost: 55, hp: 260, range: 4.6, cone: 58, dmg: 24, rate: 0.75, color: '#8ef0ff', icon: 'ic',
    branches: {
      A: { name: '穿甲脉冲', intel: 1, cost: 60, desc: '射击变为贯穿光束：沿朝向打穿直线上所有敌人，每个 34 点伤害，适合守长直道。' },
      B: { name: '压制干扰', intel: 1, cost: 60, desc: '每次同时打 2 个目标，命中减速 45% 持续 2 秒；优先锁定飞行和移动最快的目标。' },
    },
    desc: '在朝向决定的扇形区域内进行远程单体攻击，地面与飞行敌人都能打。部署时由玩家设定朝向，之后可在选中面板里调整朝向，但要重新校准 1.5 秒，期间不能射击。不能主动选中未显形的伪装目标。',
  },
  sandbox: {
    name: '沙箱', role: '检测 / 范围', place: ['plat'], cost: 65, hp: 300, range: 2.8, detect: 3.2, dmg: 18, aoe: 1.15, rate: 1.4, color: '#c8a0ff', icon: 'sb',
    up: { cost: 60, range: 3.3, dmg: 28, detect: 3.8 },
    desc: '检测范围内伪装或潜伏的目标并使其显形，对地面敌人进行范围攻击（爆炸半径 1.15 格），适合处理汇聚的流量。不能攻击飞行目标。',
    up2: '2 级「动态分析沙箱」：射程 3.3、检测 3.8，伤害 28，爆炸处留下 2 秒减速区。',
  },
  repair: {
    name: '修复进程', role: '治疗', place: ['plat'], cost: 50, hp: 240, range: 2.8, heal: 24, color: '#6dffa8', icon: 'rp',
    up: { cost: 55, heal: 34, beams: 2 },
    skill: { name: '冗余切换', cd: 24, dur: 7, desc: '为范围 3 格内的友塔提供 180 点护盾（持续 7 秒）并解除加密。' },
    desc: '不攻击敌人，持续治疗范围内生命比例最低的受损友塔（包括节点上的塔）。被加密时停止治疗。',
    up2: '2 级「双活修复」：同时治疗 2 座塔，每秒 34 点。',
  },
};
export const TOWER_ORDER = ['firewall', 'honeypot', 'gate', 'interceptor', 'sandbox', 'repair'];

export const ENEMIES = {
  worm: { name: '蠕虫', hp: 60, speed: 1.25, block: 1, melee: 9, rate: 0.8, reward: 4, core: 1, color: '#ff4fa0',
    desc: '被阻挡时持续撕咬挡住它的塔；首次经过直通的交换节点时复制出一个同伴，复制体不再复制。' },
  flood: { name: '洪泛团', hp: 280, speed: 0.72, block: 2, melee: 16, rate: 1.0, node: 55, nodeRate: 1.4, reward: 10, intel: 0.34, core: 2, color: '#ff7a2e',
    desc: '占用 2 点阻挡容量。会离开路线，走到附近被隔离节点的可通行一侧，重击节点上的塔或隔离器；打通后沿重新开放的道路前进。' },
  trojan: { name: '木马', hp: 120, speed: 1.0, block: 1, melee: 10, rate: 1.0, reward: 8, core: 1, payload: 70, color: '#ffe14d',
    desc: '伪装成正常封装数据包，显形前不能被远程单体攻击选中；沙箱检测、经过旧链路、被阻挡都会让它显形。未显形就被范围攻击消灭时释放载荷，伤害 1.6 格内的塔。' },
  ransom: { name: '勒索者', hp: 150, speed: 0.85, block: 1, melee: 6, rate: 1.2, rRate: 2.2, ranged: 13, range: 2.7, enc: 4, reward: 10, intel: 0.34, core: 2, color: '#ff3b3b',
    desc: '边移动边远程攻击射程内的塔（包括平台上的塔），造成伤害并施加加密；射程内有蜜罐时优先攻击蜜罐。' },
  hotspot: { name: '伪热点', hp: 85, speed: 1.45, flying: true, reward: 6, core: 1, color: '#d36bff',
    desc: '飞行单位：沿无线层从入口直飞最近的出口，不受地面道路和阻挡影响，只有拦截器能攻击它。' },
  packer: { name: '加壳器', hp: 150, speed: 0.8, block: 1, melee: 8, rate: 1.0, shield: 70, shieldCd: 6, reward: 10, intel: 0.34, core: 1, color: '#36e0c0',
    desc: '每 6 秒为 2 格内的同伴套上 70 点可被打破的护盾（自己除外），保护成群敌人推进。' },
};

export const BOSSES = {
  wankui: { name: '万傀', title: '僵尸网络控制者', map: 0, hp: 3800, speed: 0.42, block: 4, melee: 40, rate: 1.2, reward: 120, core: 12, color: '#ff5030',
    desc: '以僵尸网络的群体控制为主题。「洪峰」：预警后冲击一个被隔离的节点，重创节点上的塔、冲毁隔离器，并波及周围的塔。生命低于 50% 进入第二阶段，每隔一段时间释放成群蠕虫。' },
  shenlou: { name: '蜃楼', title: '路由欺骗者', map: 1, hp: 4400, speed: 0.46, block: 4, melee: 36, rate: 1.2, reward: 140, core: 12, color: '#b06bff',
    desc: '以路由欺骗为主题。「伪路由」：预警后在前方链路制造临时路由黑洞，截断通行、迫使各入口改道（不会选会封死道路的位置）。生命低于 50% 发动「路由风暴」，清除附近塔的护盾并让它们暂时受损。' },
  zheying: { name: '蛰影', title: '攻击组织核心', map: 2, hp: 5400, speed: 0.44, block: 4, melee: 48, rate: 1.2, reward: 160, core: 15, color: '#ff2a6a',
    desc: '「潜伏」：需要沙箱检测才能被远程单体攻击选中。生命低于 70% 「提权」：护甲强化（受伤 -40%），周期性放出木马。生命低于 35% 「破坏」：预警后锁死前方一段运维环，改变道路。' },
};

export const ITEMS = {
  isolator: { name: '应急隔离器', res: 'intel', cost: 1, cd: 20, hp: 320, dur: 15, icon: 'iso',
    desc: '临时隔离一个直通节点 15 秒，有 320 点耐久，会被敌人冲毁；守住它不产生情报。' },
  downgrade: { name: '协议降级', res: 'intel', cost: 2, cd: 30, radius: 2, dur: 12, icon: 'dg',
    desc: '让目标周围 2 格内的链路暂时使用旧协议 12 秒：地面敌人减速、木马显形，敌人会按新的通行速度重新选路。' },
  restore: { name: '备份还原', res: 'compute', cost: 30, cd: 12, icon: 'rs',
    desc: '恢复一座塔 50% 的最大生命，并解除加密。' },
};
export const ITEM_ORDER = ['isolator', 'downgrade', 'restore'];

export const STATUS = [
  { name: '伪装', desc: '木马显形前、蛰影潜伏时，拦截器不能主动选中它们；沙箱检测范围、旧链路、被阻挡、蜜罐反制都能使其显形。范围攻击可以波及伪装目标。' },
  { name: '护盾', desc: '先于生命吸收伤害。加壳器给敌人套盾；修复进程的「冗余切换」给塔套盾；蜃楼的路由风暴会清除塔的护盾。' },
  { name: '加密', desc: '勒索者的攻击会加密塔：被加密的塔停止攻击、治疗和释放技能，但仍然阻挡敌人、维持节点隔离。4 秒后自动解除，之后 3 秒内不会再被加密；也可用冗余切换或备份还原立即解除。' },
  { name: '减速', desc: '旧链路、协议降级、压制干扰、动态分析沙箱的减速区会降低地面敌人的移动速度。' },
  { name: '诱捕', desc: '蜜罐的技能：被困的敌人不能移动和攻击。' },
  { name: '阻挡', desc: '防火墙和蜜罐拦住敌人交战，但不改变道路的通行状态；超过阻挡容量的敌人继续前进。' },
  { name: '画面标识', desc: '敌人脚下：金色环 = 被诱捕，紫色环 = 减速，红色环 = 被标记，黄色环 = 已显形的木马。塔上方红锁 = 加密，青色泡 = 护盾。橙红连线 = 阻挡与近战，金线 = 被蜜罐诱来，绿线 = 治疗，红色弧弹 = 勒索者远程攻击。节点底环：绿 = 直通，红 = 隔离，黄闪 = 再隔离间隔。路线颜色：青 = 入口 A，绿 = 入口 B，黄 = 入口 C；白色虚线 = 预览，红色虚线 = 刚被替换的旧路线。' },
];
export const TERRAIN = [
  { name: '链路', desc: '恶意程序与业务流量经过的道路。防火墙和蜜罐可以部署在入口、出口之外的链路上。' },
  { name: '旧链路', desc: '保留旧协议的道路：地面敌人在上面速度减半、伪装的木马显形。敌人选路时会考虑它较慢的通行速度。' },
  { name: '交换节点', desc: '链路交汇处的网络设备。部署防火墙、网闸或插入应急隔离器后节点被隔离，不能通行；结构被摧毁、撤下或到期后旁路直通，并有 6 秒再次隔离间隔。' },
  { name: '设备平台', desc: '高出链路的平台，部署拦截器、沙箱和修复进程；敌人不能通行。' },
  { name: '障碍', desc: '数据设施、公网流和气隙：不能通行，也不能部署。' },
  { name: '入口 / 出口', desc: '入口是威胁流量接入处；出口是中枢（数据库、数据中心、控制核心）。敌人到达出口会降低中枢完整度。' },
];

// ---- 波次 ----
function rngOf(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export { rngOf };
const INTRO = ['worm', 'worm', 'flood', 'trojan', 'hotspot', 'ransom', 'packer'];
const COUNT = { worm: 4, flood: 2, trojan: 3, ransom: 2, hotspot: 3, packer: 2 };
const GAP = { worm: 0.9, flood: 2.2, trojan: 1.3, ransom: 2.0, hotspot: 1.2, packer: 2.4 };
export function makeWaves(mi) {
  const def = MAP_DEFS[mi], n = def.waves, ents = def.entries.map(e => e.key), rnd = rngOf(1000 + mi * 77);
  const waves = [];
  const floodWave = mi === 0 ? -1 : (mi === 1 ? 10 : 11);
  for (let w = 0; w < n; w++) {
    const hpMul = 1 + [0.085, 0.1, 0.092][mi] * w + 0.05 * mi, groups = [];
    let newType = w < INTRO.length && INTRO.indexOf(INTRO[w]) === w ? INTRO[w] : null;
    const pool = [...new Set(INTRO.slice(0, Math.min(w + 1, INTRO.length)))];
    if (w === n - 1) {
      const bossKey = ['wankui', 'shenlou', 'zheying'][mi];
      const be = ents[mi === 1 ? 2 : 0];
      groups.push({ entry: be, type: bossKey, count: 1, gap: 0, delay: 2, boss: true });
      ents.forEach((e, k) => { groups.push({ entry: e, type: 'worm', count: 6, gap: 0.8, delay: 1 + k }); groups.push({ entry: e, type: k % 2 ? 'packer' : 'flood', count: 2, gap: 2.5, delay: 8 + k * 2 }); });
      groups.push({ entry: ents[ents.length - 1], type: 'hotspot', count: 4, gap: 1.4, delay: 14 });
      waves.push({ groups, hpMul, boss: bossKey, label: '最终波 · Boss' });
      continue;
    }
    if (w === floodWave) {
      ents.forEach((e, k) => {
        groups.push({ entry: e, type: 'worm', count: 6, gap: 0.8, delay: 0.5 });
        groups.push({ entry: e, type: 'flood', count: 2, gap: 2.2, delay: 3 });
        groups.push({ entry: e, type: ['ransom', 'trojan', 'packer'][k % 3], count: 2, gap: 2, delay: 7 });
      });
      waves.push({ groups, hpMul, flood: true, label: '洪峰' });
      continue;
    }
    const ng = 2 + Math.floor(w / 3);
    for (let g = 0; g < ng; g++) {
      const entry = ents[(w + g) % ents.length];
      let type = g === 0 && newType ? newType : pool[Math.floor(rnd() * pool.length)];
      const cnt = Math.max(1, Math.round(COUNT[type] * (1 + w * 0.08)));
      groups.push({ entry, type, count: cnt, gap: GAP[type], delay: g * 4 + rnd() * 2 });
    }
    waves.push({ groups, hpMul, newType: w === 1 ? null : newType, label: newType && w !== 1 ? '新威胁：' + ENEMIES[newType].name : '' });
  }
  return waves;
}
