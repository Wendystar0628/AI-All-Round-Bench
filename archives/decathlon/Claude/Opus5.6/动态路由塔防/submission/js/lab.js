// 菜单背景的自动对局，以及图鉴“试验台”的演示编排（全部跑在同一套战斗逻辑上）
import { WAVES } from './waves.js';
const at = (s, x, y) => y * s.g.w + x;
const P = (s, type, x, y, dir, o = {}) => s.place(type, at(s, x, y), dir || 0, { free: true, ...o });
export const BACKDROPS = {
  intranet(s) { P(s, 'gate', 16, 7, 0, { level: 2 }); P(s, 'firewall', 5, 5, 0, { level: 2 }); P(s, 'firewall', 14, 2, 0); P(s, 'interceptor', 4, 4, 1.1, { level: 2, branch: 'a' }); P(s, 'interceptor', 6, 6, -1, { level: 2, branch: 'b' }); P(s, 'interceptor', 14, 3, -2.4, {}); P(s, 'sandbox', 13, 4, 0, { level: 2 }); P(s, 'repair', 6, 8, 0, { level: 2 }); P(s, 'repair', 15, 7, 0); P(s, 'honeypot', 9, 10, 0, { level: 2, branch: 'b' }); P(s, 'sandbox', 9, 9, 0, { level: 2 }); P(s, 'interceptor', 9, 11, 1.2, { level: 2, branch: 'b' }); },
  backbone(s) { P(s, 'firewall', 6, 9, 0, { level: 2 }); P(s, 'interceptor', 5, 10, 0, { level: 2, branch: 'a' }); P(s, 'interceptor', 5, 5, 0.6, { level: 2, branch: 'b' }); P(s, 'sandbox', 7, 9, 0, { level: 2 }); P(s, 'repair', 5, 4, 0, { level: 2 }); P(s, 'firewall', 17, 9, 0, { level: 2 }); P(s, 'interceptor', 18, 4, 0.2, { level: 2, branch: 'a' }); P(s, 'sandbox', 18, 8, 0); P(s, 'repair', 16, 10, 0); P(s, 'honeypot', 12, 2, 0, { level: 2, branch: 'a' }); P(s, 'interceptor', 13, 1, 0.2, {}); P(s, 'interceptor', 11, 3, 2.8, { level: 2, branch: 'b' }); },
  airgap(s) { P(s, 'firewall', 5, 7, 0, { level: 2 }); P(s, 'interceptor', 4, 6, 0.4, { level: 2, branch: 'b' }); P(s, 'interceptor', 6, 8, -0.4, { level: 2, branch: 'a' }); P(s, 'sandbox', 6, 6, 0, { level: 2 }); P(s, 'repair', 4, 8, 0, { level: 2 }); P(s, 'firewall', 17, 7, 0, { level: 2 }); P(s, 'sandbox', 18, 8, 0, { level: 2 }); P(s, 'interceptor', 16, 8, 0.4, { level: 2, branch: 'b' }); P(s, 'repair', 15, 4, 0); P(s, 'honeypot', 12, 3, 0, { level: 2, branch: 'b' }); P(s, 'interceptor', 13, 4, 2.9, {}); },
};
export function runBackdrop(s, dt) {
  if (s.map.id === 'lab') return; if (s.phase !== 'combat') { s.phase = 'combat'; s.wave = 6; }
  s.bt = (s.bt ?? 0) - dt; if (s.bt <= 0 && s.enemies.length < 26) { const L = WAVES[s.map.id].list, w = L[5 + ((s.bn = (s.bn || 0) + 1) * 3) % (L.length - 6)]; s.bt = 17; s.waveClock = 0; s.queue = s.queue.map(q => ({ ...q, at: Math.max(0, q.at - 17) })); for (const g of w.groups) for (let i = 0; i < Math.min(5, g.n); i++) s.queue.push({ at: g.at * 0.7 + i * g.gap, e: g.e, gate: g.gate }); s.queue.sort((a, b) => a.at - b.at); }
  for (const t of s.towers) { if (t.hp < t.maxHp * 0.3) t.hp = t.maxHp * 0.3 + 1; if (t.type === 'repair' && t.skillCd <= 0 && s.towers.some(o => o.enc > 0 && Math.hypot(o.x - t.x, o.z - t.z) < t.st.range)) s.skill(t.id); if (t.type === 'honeypot' && t.skillCd <= 0 && t.held.length > 1) s.skill(t.id); }
}

// ---------- 试验台 ----------
// 每项：note 说明、cam 取景、len 循环秒数、setup、at:[[秒, 动作]]
const S = (s, type, gate = 'A', o = {}) => s.spawn(type, gate, o);
const worms = (n, gap = 0.7, t0 = 0.2) => Array.from({ length: n }, (_, i) => [t0 + i * gap, s => S(s, 'worm', 'A', { cell: at(s, 1, 2), wave: 1 })]);
const foe = (type, t, n = 1, gap = 1, x = 1, o = {}) => Array.from({ length: n }, (_, i) => [t + i * gap, s => S(s, type, 'A', { cell: at(s, x, 2), wave: 1, ...o })]);
const lv = b => b ? { level: 2, branch: b === '2' ? undefined : b } : {};
const NEAR = { x: 6, z: 2.4, dist: 13.5, pitch: 0.66, yaw: 0.28 }, WIDE = { x: 6, z: 3.1, dist: 18, pitch: 0.82, yaw: 0.12 };
export const LABS = {
  firewall: b => ({ cam: NEAR, len: 15, note: b ? '状态检测：一次横扫拦下的全部目标' : '超过 3 点容量的敌人会从旁边通过', setup: s => P(s, 'firewall', 5, 2, 0, lv(b)), at: worms(7, 0.55) }),
  honeypot: b => ({ cam: NEAR, len: 14, note: b === 'a' ? '高交互：被困目标承受更多伤害' : b === 'b' ? '蜜网：啃咬它的敌人反受其害' : '引诱附近的敌人，再用“诱捕”困住', setup: s => { P(s, 'honeypot', 7, 2, 0, lv(b)); P(s, 'interceptor', 6, 3, 0.1); }, at: [...worms(b === 'b' ? 8 : 4, 0.6), [6, s => s.skill(s.towers[0].id)]] }),
  gate: b => ({ cam: WIDE, len: 18, note: b ? '失效闭锁：被冲垮后节点仍隔离 7 秒' : '隔离节点，流量改走绕行线；洪泛团会来冲击它', setup: s => { P(s, 'gate', 6, 2, 0, { ...lv(b), hp: b ? 0.35 : 0.55 }); }, at: [...worms(3), ...foe('flood', 0.6, 2, 1.2, 2)] }),
  interceptor: b => ({ cam: NEAR, len: 13, note: b === 'a' ? '贯穿：一条直线上的目标全部命中' : b === 'b' ? '压制：弹幕让目标减速、出手变慢' : '只攻击朝向扇区以内的目标', setup: s => P(s, 'interceptor', b === 'a' ? 8 : 6, b === 'a' ? 1 : 3, b === 'a' ? -1.35 : -3.14, lv(b)), at: [...worms(5, 0.5), ...foe('drone', 3, 2, 1)] }),
  sandbox: b => ({ cam: NEAR, len: 13, note: b ? '动态引爆：落点留下隔离场' : '先让伪装的木马显形，再投放引爆舱', setup: s => P(s, 'sandbox', 6, 3, 0, lv(b)), at: [...foe('trojan', 0.2, 2, 1.2, 2), ...worms(4, 0.4, 1)] }),
  repair: b => ({ cam: NEAR, len: 15, note: b ? '集群自愈：同时治疗三座塔' : '治疗受损最重的塔；“冗余切换”提供护盾', setup: s => { P(s, 'repair', 6, 3, 0, lv(b)); P(s, 'firewall', 5, 2, 0, { hp: 0.4 }); P(s, 'interceptor', 4, 3, 2.8, { hp: 0.5 }); P(s, 'interceptor', 8, 3, -2.6, { hp: 0.4 }); }, at: [...worms(4, 0.6), ...foe('ransom', 2, 1), [8, s => s.skill(s.towers[0].id)]] }),
  worm: () => ({ cam: WIDE, len: 13, note: '经过直通节点时复制，复制体不再复制', setup: s => { P(s, 'firewall', 9, 2, 0, lv('2')); }, at: worms(4, 0.8) }),
  flood: () => ({ cam: NEAR, len: 15, note: '离开道路，冲击被隔离的节点', setup: s => { P(s, 'gate', 6, 2, 0, { hp: 0.6 }); P(s, 'interceptor', 4, 1, 0.5); }, at: foe('flood', 0.2, 2, 1.6) }),
  trojan: () => ({ cam: NEAR, len: 14, note: '前半段被贯穿波及而提前爆开，后半段先由沙箱检测', setup: s => { P(s, 'sandbox', 8, 1, 0); P(s, 'firewall', 9, 2, 0); }, at: foe('trojan', 0.2, 4, 1.8) }),
  ransom: () => ({ cam: NEAR, len: 14, note: '射击平台上的塔并加密它', setup: s => { P(s, 'interceptor', 6, 1, -1.2); P(s, 'interceptor', 8, 3, -2); }, at: foe('ransom', 0.2, 2, 2.5, 2) }),
  drone: () => ({ cam: { ...WIDE, y: 0.8 }, len: 12, note: '沿无线层直飞出口，防火墙拦不住', setup: s => { P(s, 'firewall', 4, 2, 0); P(s, 'interceptor', 8, 3, -2.2); }, at: foe('drone', 0.2, 4, 1.1, 0) }),
  packer: () => ({ cam: NEAR, len: 14, note: '为同伴套上护盾', setup: s => { P(s, 'firewall', 7, 2, 0, lv('2')); P(s, 'interceptor', 6, 3, -2.6); }, at: [...worms(4, 0.5), ...foe('packer', 0.8)] }),
  puppet: () => ({ cam: WIDE, len: 20, note: '“洪峰”冲击被隔离的节点，受创后释放蠕虫', setup: s => { P(s, 'firewall', 6, 2, 0, lv('2')); P(s, 'interceptor', 4, 1, 0.5, lv('b')); }, at: [[0.1, s => { const b = S(s, 'puppet', 'A', { cell: at(s, 2, 2) }); b.timers.surge = 2.5; }], [9, s => { const b = s.enemies.find(e => e.boss); if (b) b.hp = b.maxHp * 0.68; }]] }),
  mirage: () => ({ cam: WIDE, len: 22, note: '“伪路由”制造黑洞，随后发动“路由风暴”', setup: s => { P(s, 'interceptor', 4, 1, 0.6, lv('b')); P(s, 'repair', 6, 1, 0); P(s, 'interceptor', 4, 3, 2.6); }, at: [[0.1, s => { const b = S(s, 'mirage', 'A', { cell: at(s, 1, 2) }); b.timers.hole = 99; s.castHole(b, 'hole', 3, 8, 1, [at(s, 6, 2)]); }], [4, s => s.towers[1] && s.skill(s.towers[1].id)], [11, s => { const b = s.enemies.find(e => e.boss); if (b) { b.hp = b.maxHp * 0.5; b.timers.storm = 1.5; } }]] }),
  umbra: () => ({ cam: WIDE, len: 24, note: '潜伏、提权、破坏三个阶段依次展示', setup: s => { P(s, 'sandbox', 4, 3, 0); P(s, 'interceptor', 6, 3, -2.4, lv('b')); }, at: [[0.1, s => S(s, 'umbra', 'A', { cell: at(s, 1, 2) })], [7, s => { const b = s.enemies.find(e => e.boss); if (b) b.hp = b.maxHp * 0.7; }], [14, s => { const b = s.enemies.find(e => e.boss); if (b) { b.hp = b.maxHp * 0.36; b.timers.lock = 99; s.castHole(b, 'lock', 3, 6, 3, [at(s, 7, 2), at(s, 8, 2), at(s, 9, 2)]); } }]] }),
  isolator: () => ({ cam: WIDE, len: 16, note: '插入直通节点，流量立即改走绕行线', setup: () => { }, at: [...worms(6, 0.9), [2.6, s => s.useItem('isolator', at(s, 6, 2), { free: true })], [12.5, s => { const n = s.nodes[0]; if (n.by) n.iso.t = 0.1; }]] }),
  downgrade: () => ({ cam: WIDE, len: 14, note: '范围内的链路改用旧协议：减速并使木马显形', setup: s => P(s, 'interceptor', 6, 3, -3.1), at: [...worms(3, 0.9), ...foe('trojan', 0.4, 3, 1.4), [1.8, s => s.useItem('downgrade', at(s, 5, 2), { free: true })]] }),
  backup: () => ({ cam: NEAR, len: 10, note: '恢复 55% 生命并解除加密', setup: s => { const t = P(s, 'firewall', 5, 2, 0, { ...lv('2'), hp: 0.25 }); t.enc = t.encMax = 5; }, at: [...worms(4, 0.5), [3, s => s.useItem('backup', at(s, 5, 2), { free: true })]] }),
  shield: () => ({ ...LABS.repair(), note: '先于生命吸收伤害，到时消散', at: [...worms(5, 0.5), [1.5, s => s.skill(s.towers[0].id)], [10, s => { s.towers[0].skillCd = 0; }]] }),
  encrypt: () => ({ ...LABS.ransom(), note: '停止攻击、治疗与技能，但不解除阻挡或隔离' }),
  reveal: () => ({ ...LABS.sandbox(), note: '检测进度满后显形，远程塔才能选中' }),
  slow: () => ({ ...LABS.interceptor('b'), note: '只取最强的一项减速' }),
  trap: () => ({ ...LABS.honeypot('a'), note: '被困目标不能移动，也不能攻击' }),
  block: () => ({ ...LABS.firewall(), note: '每格亮点代表一份阻挡容量' }),
  storm: () => ({ ...LABS.mirage(), note: '护盾被击碎，短时间内攻击与治疗变慢', at: [[0.1, s => { const b = S(s, 'mirage', 'A', { cell: at(s, 3, 2) }); b.timers.hole = 99; b.timers.storm = 3; b.hp = b.maxHp * 0.5; }], [2, s => s.towers[1] && s.skill(s.towers[1].id)]] }),
  link: () => ({ cam: { x: 4, z: 2, dist: 9, pitch: 0.7, yaw: 0.3 }, len: 12, note: '业务流量与入侵者共用同一条链路', setup: s => P(s, 'firewall', 4, 2, 0), at: worms(3) }),
  platform: () => ({ cam: { x: 6, z: 3, dist: 8, pitch: 0.6, yaw: 0.4 }, len: 12, note: '高出链路，敌人不能通行', setup: s => { P(s, 'sandbox', 6, 3, 0); }, at: worms(4) }),
  obstacle: () => ({ cam: { x: 6.4, z: 4, dist: 8, pitch: 0.7, yaw: -0.3 }, len: 12, note: '不能通行，也不能部署', setup: () => { }, at: worms(3) }),
  node: () => ({ cam: { x: 6, z: 2.4, dist: 11, pitch: 0.75, yaw: 0.2 }, len: 14, note: '绿色为直通，橙色为隔离，灰色为重新协商', setup: s => P(s, 'gate', 6, 2, 0), at: [...worms(3), [6, s => s.towers[0] && s.remove(s.towers[0].id)]] }),
  legacy: () => ({ cam: { x: 3.6, z: 4.4, dist: 10, pitch: 0.75, yaw: 0.15 }, len: 16, note: '敌人减速，伪装的木马自动显形', setup: s => P(s, 'gate', 6, 2, 0), at: [...foe('trojan', 0.1, 3, 1.4, 2), ...foe('worm', 0.6, 3, 1.4, 2)] }),
};
