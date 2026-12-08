// 实战演示：在真实对局逻辑上编排开场、操作、镜头与字幕
import { Game, DT } from './game.js';

const ease = (k) => k < 0 ? 0 : k > 1 ? 1 : k * k * (3 - 2 * k);
const cardPos = (key) => (app) => { const c = document.querySelector(`.card[data-key="${key}"]`); if (!c) return [app.R.W / 2, app.R.H - 60]; const r = c.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height * 0.45]; };
const cellPos = (x, y, h = 0.1) => (app) => { const [sx, sy] = app.R.project(x, y, h); return [sx, sy]; };
const elPos = (sel) => (app) => { const c = document.querySelector(sel); if (!c) return [app.R.W * 0.85, app.R.H * 0.5]; const r = c.getBoundingClientRect(); return [r.left + r.width * 0.3, r.top + r.height / 2]; };
const center = (app) => [app.R.W * 0.55, app.R.H * 0.45];
const enemyPos = (pred, h = 0.6) => (app) => { const e = app.game.enemies.find(e => e.alive && pred(e)); return e ? [e.x, e.y] : null; };
function prewarm(g, sec) { const n = Math.round(sec / DT); for (let i = 0; i < n; i++) g.step(); g.events.length = 0; }
function spawnList(g, list) { g.waveActive = true; for (const [at, entry, type, count, gap] of list) for (let k = 0; k < count; k++) g.spawns.push({ at: g.t + at + k * gap, entry, type, hpMul: g.waves[g.wave].hpMul }); g.spawns.sort((a, b) => a.at - b.at); }

export const DEMOS = [
  {
    name: '分段取舍', sub: '分段内网 · 网闸隔离西边界节点', map: 0, duration: 19,
    setup(g) {
      g.compute = 600; g.intel = 6; g.wave = 5; g.countdown = 0;
      g.place('firewall', 12, 2); g.place('firewall', 14, 1); g.place('interceptor', 11, 1, 0); g.place('interceptor', 11, 3, 0);
      g.place('sandbox', 13, 3); g.place('repair', 13, 1); g.place('interceptor', 4, 6, 1); g.place('sandbox', 2, 8);
      g.towers.forEach((t, i) => { t.hp = t.maxHp * (i % 2 ? 0.62 : 0.78); });
      spawnList(g, [[0, 'B', 'worm', 5, 1.1], [3, 'B', 'ransom', 1, 0], [6, 'B', 'flood', 1, 0], [0.2, 'A', 'worm', 3, 1.0], [9.6, 'A', 'worm', 4, 0.75], [9.0, 'A', 'trojan', 2, 1.0], [10.2, 'A', 'flood', 2, 1.2], [11, 'B', 'worm', 3, 1.1], [13.5, 'A', 'worm', 3, 0.9], [15, 'A', 'ransom', 1, 0]]);
      prewarm(g, 4.5); g.compute = 180;
    },
    cam: [
      { t: 0, x: 10.5, y: 7.6, dist: 1.0, yaw: 0, pitch: 0.98 },
      { t: 2.6, x: 10.5, y: 7.6, dist: 1.0, yaw: 0, pitch: 0.98 },
      { t: 4.2, x: 7.5, y: 4.2, dist: 0.62, yaw: -0.22, pitch: 0.92 },
      { t: 8.5, x: 7.5, y: 4.2, dist: 0.62, yaw: -0.22, pitch: 0.92 },
      { t: 10.5, x: 11.5, y: 3.6, dist: 0.5, yaw: 0.18, pitch: 0.82 },
      { t: 15.5, x: 9.5, y: 3.6, dist: 0.56, yaw: -0.1, pitch: 0.86 },
      { t: 18.5, x: 10.5, y: 6.5, dist: 0.85, yaw: 0, pitch: 0.95 },
    ],
    subs: [
      [0.3, 3.9, '【分段取舍】分段内网 · 第 6 波。门户网站 A 的流量沿西侧办公网段南下，邮件网关 B 经 DMZ 直奔核心数据库。'],
      [4.2, 7.3, '玩家把网闸拖向西边界节点：预览中 A 的新路线（白色虚线）折向 DMZ 互联，与 B 汇流。'],
      [7.5, 11.2, '确认隔离：路由收敛，西边界节点前的敌人原地掉头，改走 DMZ 互联（红色虚线是旧路线）。'],
      [11.4, 15.3, '代价：两路流量在 DMZ 汇流，防火墙承受双倍压力；洪泛团偏离路线，折返冲击网闸。'],
      [15.5, 19, '守方在汇流点集中火力清掉一批敌人，但防火墙和网闸都在掉血——隔离不是免费的。'],
    ],
    cursor: [
      { t: 2.6, to: center }, { t: 3.6, to: cardPos('gate') }, { t: 4.0, to: cardPos('gate'), press: true, drag: ['tower', 'gate'] },
      { t: 5.7, to: cellPos(3, 5, 0.1) }, { t: 7.2, to: cellPos(3, 5, 0.1), release: true }, { t: 8.0, to: cellPos(6, 7, 0.1) }, { t: 9.0, hide: true },
    ],
  },
  {
    name: '旁路直通', sub: '骨干流域 · 洪峰冲垮汇聚节点', map: 1, duration: 19,
    setup(g) {
      g.compute = 700; g.intel = 8; g.wave = 9; g.countdown = 0;
      g.place('gate', 14, 4); g.place('repair', 13, 5); g.place('interceptor', 15, 2, 3); g.place('interceptor', 13, 2, 1);
      g.place('interceptor', 9, 5, 1); g.place('interceptor', 9, 11, 2); g.place('sandbox', 7, 13); g.place('firewall', 7, 12); g.place('interceptor', 13, 11, 1); g.place('sandbox', 15, 11); g.place('sandbox', 9, 4); g.place('interceptor', 7, 10, 3);
      for (const t of g.towers) { if (t.type === 'interceptor') g.upgrade(t, t.x === 9 && t.y === 5 ? 'B' : 'A'); else if (t.type === 'sandbox') g.upgrade(t); }
      const gt = g.towers.find(t => t.type === 'gate'); gt.hp = gt.maxHp * 0.5; g.waves[10].hpMul = 1.5;
      g.startWave(); prewarm(g, 9); g.compute = 160;
    },
    cam: [
      { t: 0, x: 11.5, y: 8, dist: 1.0, yaw: 0, pitch: 0.98 },
      { t: 2.2, x: 11.5, y: 8, dist: 1.0, yaw: 0, pitch: 0.98 },
      { t: 3.8, x: 13.5, y: 4.2, dist: 0.5, yaw: 0.25, pitch: 0.85 },
      { t: 7.2, x: 13.5, y: 5.5, dist: 0.62, yaw: 0.15, pitch: 0.9 },
      { t: 9.0, x: 9, y: 9.5, dist: 0.66, yaw: -0.15, pitch: 0.92 },
      { t: 13.5, x: 8.5, y: 10, dist: 0.58, yaw: -0.25, pitch: 0.86 },
      { t: 18.5, x: 11, y: 9, dist: 0.85, yaw: 0, pitch: 0.95 },
    ],
    subs: [
      [0.3, 3.6, '【旁路直通】骨干流域 · 洪峰：三个入口同时大量出兵。专线汇聚节点已被网闸隔离，C、B 被导向数据中心 X。'],
      [3.8, 6.0, '洪泛团离开路线，围攻汇聚节点上的网闸；修复进程勉强维持。'],
      [6.1, 9.2, '网闸被冲垮：节点旁路直通，C、B 的路线改回旧专线 → 数据中心 Y（红色虚线为旧路线）。'],
      [9.4, 12.6, '玩家同时把「协议降级」投向 A 的路线：橙色区域内链路降为旧协议。'],
      [12.8, 16.2, '降级生效：A 线敌人减速、木马显形，拦截器与沙箱在隧道口集中火力。'],
      [16.4, 19, '汇聚节点恢复直通后进入 6 秒再隔离间隔——反复改道要付出代价。'],
    ],
    cursor: [
      { t: 8.6, to: center }, { t: 9.5, to: cardPos('downgrade') }, { t: 9.9, to: cardPos('downgrade'), press: true, drag: ['item', 'downgrade'] },
      { t: 11.2, to: cellPos(8, 10, 0.1) }, { t: 12.6, to: cellPos(8, 10, 0.1), release: true }, { t: 13.4, to: cellPos(10, 8.5, 0.1) }, { t: 14.2, hide: true },
    ],
    actions: [[6.0, (g) => { const t = g.towers.find(t => t.type === 'gate'); if (t) { t.shield = 0; g.dmgTower(t, 99999); } }]],
  },
  {
    name: '蛰影现身', sub: '气隙深层 · 第 16 波 Boss', map: 2, duration: 19,
    setup(g) {
      g.compute = 900; g.intel = 10; g.wave = 14; g.countdown = 0; g.waves[15].hpMul = 1.2;
      g.place('firewall', 14, 3); g.place('interceptor', 13, 2, 0); g.place('sandbox', 16, 2); g.place('repair', 15, 2); g.place('interceptor', 18, 7, 1);
      g.place('interceptor', 5, 6, 1); g.place('sandbox', 7, 12); g.place('firewall', 9, 15); g.place('interceptor', 16, 12, 1); g.place('sandbox', 14, 14); g.place('firewall', 15, 15);
      g.startWave(); g.spawns = g.spawns.filter(s => s.type === 'zheying' || s.at < g.t + 8);
      spawnList(g, [[3.5, 'A', 'ransom', 2, 1.2], [6, 'C', 'ransom', 1, 0]]);
      prewarm(g, 10.5); g.compute = 220;
      const b = g.enemies.find(e => e.type === 'zheying'); if (b) { b.hp = b.maxHp * 0.42; b.phase = 1; b.latent = false; b.sk2 = 3; }
    },
    cam: [
      { t: 0, x: 11.5, y: 8.5, dist: 1.0, yaw: 0, pitch: 0.98 },
      { t: 2.0, x: 11.5, y: 8.5, dist: 1.0, yaw: 0, pitch: 0.98 },
      { t: 3.6, follow: 'boss', dist: 0.5, yaw: 0.3, pitch: 0.85 },
      { t: 5.2, follow: 'boss', dist: 0.52, yaw: 0.3, pitch: 0.85 },
      { t: 6.4, x: 15, y: 4, dist: 0.5, yaw: 0.2, pitch: 0.85 },
      { t: 9.8, x: 15, y: 4.5, dist: 0.55, yaw: 0.2, pitch: 0.86 },
      { t: 11.4, x: 11.5, y: 8, dist: 0.86, yaw: 0.1, pitch: 1.0 },
      { t: 14.6, x: 11.5, y: 8, dist: 0.86, yaw: 0.1, pitch: 1.0 },
      { t: 16.2, follow: 'boss', dist: 0.6, yaw: -0.1, pitch: 0.9 },
      { t: 18.8, follow: 'boss', dist: 0.7, yaw: -0.1, pitch: 0.92 },
    ],
    subs: [
      [0.3, 3.0, '【蛰影现身】气隙深层 · 第 16 波：攻击组织核心「蛰影」沿运维环逼近，勒索者正在加密前线设备。'],
      [3.1, 6.4, '蛰影生命跌破 35%，进入「破坏」阶段：预警锁死前方一段运维环（红色标记）。'],
      [6.5, 8.4, '玩家选中修复进程：被加密的设备停止了攻击和治疗。'],
      [8.5, 10.7, '释放「冗余切换」：附近友塔获得护盾并解除加密，前线恢复火力。'],
      [10.8, 15.0, '锁死生效：运维环东侧被截断，各入口路线重新收敛，A 线改去过程控制核心。'],
      [15.1, 19, '蛰影随路由折返、不断放出木马——两个核心的防守相互牵制。'],
    ],
    cursor: [
      { t: 5.6, to: center }, { t: 6.6, to: cellPos(15, 2, 0.6) }, { t: 6.9, to: cellPos(15, 2, 0.6), click: 'select' },
      { t: 7.9, to: elPos('#panel [data-act="skill"]') }, { t: 8.5, to: elPos('#panel [data-act="skill"]'), click: 'skill' }, { t: 9.3, to: cellPos(13, 5, 0.1) }, { t: 10.0, hide: true },
    ],
    actions: [
      [3.0, (g) => { const b = g.enemies.find(e => e.type === 'zheying' && e.alive); if (b) { b.hp = b.maxHp * 0.34; b.skT = 0.4; } }],
      [8.3, (g) => { const r = g.towers.find(t => t.type === 'repair'); if (r) { r.enc = 0; r.skillCd = 0; } }],
      [5.0, (g) => { for (const t of g.towers) if (Math.hypot(t.x - 15, t.y - 2) < 3 && t.type !== 'repair' && !(t.enc > 0)) { t.enc = 5; g.ev('encrypt', { tower: t }); } }],
    ],
  },
];
export class DemoRunner {
  constructor(app, def) { this.app = app; this.def = def; this.t = 0; this.exportMode = false; }
  start() {
    const app = this.app, def = this.def; const g = new Game(def.map); g.noAutoWave = true; def.setup(g); g.events.length = 0;
    app.game = g; app.R.loadMap(g); app.buildDeploy(); app.sel = null; app.selKey = ''; app.selRing(); app.logs = []; app.speed = 1; app.paused = false;
    document.querySelector('#hud').classList.remove('hidden'); document.querySelector('#mapname').innerHTML = `<b>${['分段内网', '骨干流域', '气隙深层'][def.map]}</b><span>实战演示 · ${def.name}</span>`;
    app.audio.setMap(def.map); app.panel(); app.log('INFO', `实战演示「${def.name}」开始。`);
    this.t = 0; this.done = new Set(); this.cursorState = { x: app.R.W / 2, y: app.R.H / 2, vis: false }; this.dragging = false; this.ended = false;
    this.applyCam(); this.updateCursor(); this.updateSubs(); app.updateHud(true);
  }
  stop() { this.app.quietDeny = false; this.app.cancelDrag(); document.querySelector('#cursor').classList.add('hidden'); }
  advance(dt) { this.advanceTo(this.t + dt); }
  advanceTo(T) {
    T = Math.min(T, this.def.duration); const g = this.app.game;
    while (this.t + DT <= T + 1e-9) { this.t += DT; g.step(); this.runActions(); }
    this.applyCam(); this.updateCursor(); this.updateSubs();
    if (!this.exportMode && this.t >= this.def.duration - 0.02 && !this.ended) { this.ended = true; setTimeout(() => { if (this.app.demo === this) this.app.stopDemo(); }, 1200); }
  }
  runActions() {
    const g = this.app.game;
    (this.def.actions || []).forEach((a, i) => { if (!this.done.has('a' + i) && this.t >= a[0]) { this.done.add('a' + i); a[1](g, this.app); } });
    this.def.cursor.forEach((k, i) => {
      if (this.done.has('c' + i) || this.t < k.t) return; this.done.add('c' + i);
      this.applyCam(); const p = k.to ? k.to(this.app) : null;
      if (k.drag) { this.app.beginDrag(k.drag[0], k.drag[1], p[0], p[1]); this.app.placing = true; this.dragging = true; }
      if (k.release) { this.app.dragEnd(p[0], p[1]); this.dragging = false; }
      if (k.click === 'select') { const t = this.app.game.towers.find(t => t.type === 'repair'); if (t) this.app.select({ kind: 'tower', id: t.id }); }
      if (k.click === 'skill') { const b = document.querySelector('#panel [data-act="skill"]'); if (b) b.click(); }
      if (k.press || k.release || k.click) this.pulse = this.t;
    });
  }
  camKey(k) {
    const g = this.app.game; let x = k.x, y = k.y;
    if (k.follow === 'boss') { const b = g.enemies.find(e => e.boss && e.alive); if (b) { x = b.x; y = b.y; } else { x = g.map.w / 2; y = g.map.h / 2; } }
    return { x, y, dist: k.dist, yaw: k.yaw, pitch: k.pitch };
  }
  applyCam() {
    const ks = this.def.cam, R = this.app.R; let i = 0; while (i < ks.length - 1 && ks[i + 1].t <= this.t) i++;
    const a = this.camKey(ks[i]), b = this.camKey(ks[Math.min(i + 1, ks.length - 1)]);
    const k = i + 1 < ks.length ? ease((this.t - ks[i].t) / Math.max(0.01, ks[i + 1].t - ks[i].t)) : 0;
    const L = (u, v) => u + (v - u) * k; const fit = R.computeFit();
    R.cam.target.set(L(a.x, b.x) - R.cx, 0, L(a.y, b.y) - R.cy); R.cam.yaw = L(a.yaw, b.yaw); R.cam.pitch = L(a.pitch, b.pitch); R.cam.dist = fit * L(a.dist, b.dist);
    R.updateCamera();
  }
  updateCursor() {
    const ks = this.def.cursor, app = this.app, el = document.querySelector('#cursor');
    if (!ks.length || this.t < ks[0].t) { el.classList.add('hidden'); return; }
    let i = 0; while (i < ks.length - 1 && ks[i + 1].t <= this.t) i++;
    if (ks[i].hide) { el.classList.add('hidden'); return; }
    const pa = ks[i].to(app) || [app.R.W / 2, app.R.H / 2]; let p = pa;
    app.quietDeny = false;
    if (i + 1 < ks.length && !ks[i + 1].hide) { const pb = ks[i + 1].to(app) || pa; const k = ease((this.t - ks[i].t) / (ks[i + 1].t - ks[i].t)); p = [pa[0] + (pb[0] - pa[0]) * k, pa[1] + (pb[1] - pa[1]) * k]; app.quietDeny = Math.hypot(pb[0] - pa[0], pb[1] - pa[1]) > 4 && k < 0.98; }
    el.classList.remove('hidden'); el.style.transform = `translate(${p[0]}px, ${p[1]}px)`;
    el.classList.toggle('down', this.dragging || (this.pulse !== undefined && this.t - this.pulse < 0.25));
    if (this.dragging) app.dragMove(p[0], p[1]);
  }
  updateSubs() {
    const s = this.def.subs.find(s => this.t >= s[0] && this.t < s[1]); const el = document.querySelector('#subtitle');
    if (!s) { el.classList.add('hidden'); return; } if (el._s !== s) { el._s = s; el.innerHTML = s[2]; el.classList.remove('hidden'); el.classList.remove('in'); void el.offsetWidth; el.classList.add('in'); }
  }
}
