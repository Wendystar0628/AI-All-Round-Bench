// 实战演示：三段编排好的局面，在游戏本身的逻辑上实时演出。
// 光标、拖拽、点击都通过与真实鼠标相同的入口驱动（app.cardDown / pointerMove / pointerUp / pointerDown）。
import { Game } from './game.js';

const K = (c, r) => r * 19 + c;
const W = (e, t, n, gap, at = 0) => ({ e, t, n, gap, at });
const E = Math.PI / 2, WST = -Math.PI / 2, N = Math.PI;
const center = (el) => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };

export const DEMOS = [
  {
    id: 'demo-1', no: 1, map: 'intranet', mapName: '分段内网', title: '分段取舍', duration: 19,
    desc: '把网闸拖到西边界节点：预览中 A 折向 DMZ 互联，与 B 汇流；确认后办公网段的敌人掉头。',
    waves: [[W('A', 'worm', 12, 0.8), W('A', 'trojan', 2, 3.5, 3), W('B', 'worm', 10, 0.9, 1), W('B', 'swarm', 1, 1, 5), W('B', 'ransom', 1, 1, 7)]],
    setup: {
      compute: 180, intel: 3, core: 86, wave: 0, skip: 5.0,
      towers: [
        { type: 'firewall', idx: K(12, 7) }, { type: 'sandbox', idx: K(11, 7) }, { type: 'repair', idx: K(11, 6) },
        { type: 'interceptor', idx: K(13, 6), facing: WST }, { type: 'interceptor', idx: K(11, 5), facing: E },
        { type: 'firewall', idx: K(10, 8) }, { type: 'interceptor', idx: K(8, 9), facing: E },
        { type: 'interceptor', idx: K(5, 7), facing: WST }, { type: 'interceptor', idx: K(9, 2), facing: N },
        { type: 'interceptor', idx: K(13, 3), facing: N },
      ],
    },
    cam: [
      { t: 0, def: true }, { t: 2.4, cell: [5.5, 4.2], dist: 15, pitch: 0.95 }, { t: 7.4, cell: [6, 3.6], dist: 13.5, pitch: 0.92 },
      { t: 10.5, cell: [10.5, 5.8], dist: 14.5, pitch: 0.95 }, { t: 14.5, cell: [11, 6.4], dist: 12.5, pitch: 0.9 }, { t: 19, cell: [10.4, 7], dist: 15, pitch: 0.96 },
    ],
    subs: [
      [0, 3.0, '分段内网：门户网站 A 的流量正沿办公网段逼近核心。'],
      [3.0, 7.3, '把网闸拖到西边界节点——预览中 A 折向 DMZ 互联，与 B 汇流。'],
      [7.3, 11.6, '确认隔离：办公网段的敌人掉头，改走 DMZ 互联。'],
      [11.6, 15.6, '两路汇成一路：防火墙承受压力，修复进程维持防线。'],
      [15.6, 19.5, '节点隔离改写了入侵路线，汇流处的火力成为胜负手。'],
    ],
    script: [
      { t: 0.9, d: 1.5, to: (app) => app.ui.cardRect('gatekeeper') },
      { t: 2.5, act: (app, d) => { d.down(true); app.cardDown('gatekeeper', d.cx, d.cy); } },
      { t: 2.6, d: 2.1, to: (app) => app.scene.cellScreen(K(4, 4), 0.35) },
      { t: 7.4, act: (app, d) => { d.down(false); app.pointerUp(d.cx, d.cy); d.ripple(); } },
      { t: 9.4, d: 1.4, to: (app) => ({ x: window.innerWidth * 0.66, y: window.innerHeight * 0.5 }) },
    ],
    gameEvents: [
      { t: 7.4, ui: true, fn: (g) => g.deploy('gatekeeper', K(4, 4)) },
    ],
  },
  {
    id: 'demo-2', no: 2, map: 'backbone', mapName: '骨干流域', title: '旁路直通', duration: 20,
    desc: '洪峰中，洪泛团冲垮汇聚节点上的网闸，C、B 的路线改回原来的数据中心；玩家同时在 A 的路线上投下协议降级。',
    waves: [[W('A', 'worm', 8, 0.8), W('B', 'worm', 8, 0.8), W('C', 'worm', 8, 0.8), W('B', 'swarm', 2, 4, 0.5), W('C', 'swarm', 2, 4, 1.5), W('A', 'hotspot', 4, 1.4, 3), W('C', 'trojan', 3, 2, 4), W('B', 'ransom', 1, 1, 5)]],
    setup: {
      compute: 160, intel: 2, core: 82, wave: 0, skip: 3.5,
      towers: [
        { type: 'gatekeeper', idx: K(13, 1), level: 2, hp: 520 }, { type: 'firewall', idx: K(5, 6) }, { type: 'sandbox', idx: K(4, 4) },
        { type: 'interceptor', idx: K(6, 4), facing: WST }, { type: 'interceptor', idx: K(4, 3), facing: E }, { type: 'interceptor', idx: K(6, 2), facing: WST },
        { type: 'interceptor', idx: K(4, 8), facing: E }, { type: 'repair', idx: K(6, 8) }, { type: 'interceptor', idx: K(6, 9), facing: WST },
        { type: 'firewall', idx: K(13, 7) }, { type: 'interceptor', idx: K(12, 8), facing: E }, { type: 'sandbox', idx: K(12, 9) },
      ],
    },
    cam: [
      { t: 0, def: true }, { t: 3.0, cell: [12.3, 1.8], dist: 10.5, pitch: 0.85 }, { t: 5.4, cell: [12.3, 2.0], dist: 11.5, pitch: 0.85 },
      { t: 8.4, def: true }, { t: 11.5, cell: [5.5, 4.6], dist: 14, pitch: 0.95 }, { t: 15.2, cell: [5.2, 5.6], dist: 12.5, pitch: 0.9 }, { t: 20, cell: [5.4, 6.6], dist: 12, pitch: 0.9 },
    ],
    subs: [
      [0, 2.6, '骨干流域 · 洪峰：三个入口同时出兵。汇聚节点由网闸隔离，C、B 被导向数据中心 X。'],
      [2.6, 5.0, '洪泛团离开行进路线，冲击被隔离的汇聚节点。'],
      [5.0, 8.6, '网闸被冲垮：C、B 的路线改回原来的数据中心 Y。'],
      [8.6, 13.6, '同时在 A 的路线上投下协议降级——预览显示隧道变慢后 A 的新路线。'],
      [13.6, 17.2, '确认投放：隧道改用旧协议，经过的敌人减速并显形。'],
      [17.2, 20.5, '改道与道具改变了局部战况，防线重新稳住。'],
    ],
    script: [
      { t: 8.5, d: 1.4, to: (app) => app.ui.cardRect('downgrade') },
      { t: 10.0, act: (app, d) => { d.down(true); app.cardDown('downgrade', d.cx, d.cy); } },
      { t: 10.1, d: 1.7, to: (app) => app.scene.cellScreen(K(5, 4), 0.05) },
      { t: 13.6, act: (app, d) => { d.down(false); app.pointerUp(d.cx, d.cy); d.ripple(); } },
      { t: 13.9, d: 1.0, to: () => center(document.getElementById('cf-ok')) },
      { t: 15.0, act: (app, d) => { d.ripple(); app.confirmAct(); } },
      { t: 16.2, d: 1.4, to: (app) => ({ x: window.innerWidth * 0.7, y: window.innerHeight * 0.48 }) },
    ],
    gameEvents: [
      { t: 4.6, fn: (g) => { const t = g.towerAt[K(13, 1)]; if (t) t.hp = Math.min(t.hp, 30); } },
      { t: 13.6, ui: true, fn: (g) => g.useItem('downgrade', K(5, 4)) },
    ],
  },
  {
    id: 'demo-3', no: 3, map: 'airgap', mapName: '气隙深层', title: '蛰影现身', duration: 19,
    desc: '蛰影进入破坏阶段，锁死前方一段运维环，各入口的路线重新收敛；玩家选中修复进程释放“冗余切换”。',
    waves: [[W('C', 'worm', 15, 0.7), W('C', 'swarm', 3, 4, 2), W('A', 'trojan', 4, 2.2, 9), W('B', 'ransom', 2, 4, 12.5), W('B', 'worm', 14, 0.6, 17), W('B', 'swarm', 2, 5, 19)]],
    setup: {
      compute: 150, intel: 2, core: 84, wave: 0, skip: 12.5,
      spawnsAfter: [{ t: 'zheying', e: 'A', at: K(13, 3) }],
      towers: [
        { type: 'sandbox', idx: K(14, 4) }, { type: 'interceptor', idx: K(14, 5), facing: WST }, { type: 'firewall', idx: K(13, 5) },
        { type: 'repair', idx: K(14, 7) }, { type: 'interceptor', idx: K(14, 8), facing: WST },
        { type: 'firewall', idx: K(7, 10) }, { type: 'sandbox', idx: K(6, 10) }, { type: 'interceptor', idx: K(8, 10), facing: WST },
        { type: 'interceptor', idx: K(12, 10), facing: N }, { type: 'interceptor', idx: K(10, 10), facing: E },
      ],
    },
    cam: [
      { t: 0, def: true }, { t: 2.8, cell: [12.6, 5.4], dist: 12.5, pitch: 0.9 }, { t: 6.8, cell: [12.4, 6.6], dist: 11.5, pitch: 0.88 },
      { t: 9.6, cell: [12.8, 6.0], dist: 12, pitch: 0.92 }, { t: 13.5, cell: [12.6, 6.4], dist: 11, pitch: 0.9 }, { t: 19, cell: [10.5, 7.6], dist: 15, pitch: 0.95 },
    ],
    subs: [
      [0, 2.6, '气隙深层 · 第 16 波：蛰影现身，沿右侧通道潜入。'],
      [2.6, 5.8, '蛰影进入“破坏”阶段——预警：它即将锁死前方一段运维环。'],
      [5.8, 10.4, '运维环被锁死，各入口的路线重新收敛。'],
      [10.4, 14.6, '选中修复进程，释放“冗余切换”：附近友塔获得护盾并解除加密。'],
      [14.6, 19.5, '护盾顶住了压力，右侧通道的防线重新稳住。'],
    ],
    script: [
      { t: 8.0, d: 1.5, to: (app) => app.scene.cellScreen(K(14, 7), 0.95) },
      { t: 9.7, act: (app, d) => { d.ripple(); app.pointerDown(0, d.cx, d.cy); app.pointerUp(d.cx, d.cy); } },
      { t: 10.1, d: 1.1, to: () => center(document.getElementById('sel-skill')) },
      { t: 11.5, act: (app, d) => { d.ripple(); app.castSel(); } },
      { t: 12.8, d: 1.4, to: (app) => ({ x: window.innerWidth * 0.7, y: window.innerHeight * 0.5 }) },
    ],
    gameEvents: [
      { t: 1.6, fn: (g) => { const b = g.enemies.find((e) => e.isBoss); if (b) b.hp = Math.min(b.hp, b.maxHp * 0.3); } },
      { t: 9.7, ui: true, fn: (g) => { const t = g.towerAt[K(14, 7)]; if (t) g._damageTower(t, 20, null); } },
      { t: 11.5, ui: true, fn: (g) => { const t = g.towerAt[K(14, 7)]; if (t) g.castSkill(t); } },
    ],
  },
];

export class DemoPlayer {
  constructor(app) {
    this.app = app;
    this.list = DEMOS;
    this.active = false;
    this.cur = null;
    this.t = 0;
    this.cx = 0; this.cy = 0;
    this.el = document.getElementById('cursor');
    this.subEl = document.getElementById('subtitle');
    this.endT = 0;
  }

  get duration() { return this.cur ? this.cur.duration : 0; }

  start(id) {
    const d = DEMOS.find((x) => x.id === id) || DEMOS[0];
    const app = this.app;
    this.cur = d;
    this.t = 0;
    this.active = true;
    this.endT = 0;
    for (const it of d.script) { it._done = false; it._from = null; }
    const g = new Game(d.map, { waves: d.waves, seed: 777 });
    g.setup(d.setup);
    app.game = g;
    app.known = new Set();
    app.scene.loadLevel(g);
    app.ui.clearLog();
    app.cancelAct(true);
    app.select(null);
    app.paused = false; app.wasPaused = false; app.resultAt = 0;
    app.updateInsets();
    app.audio.setTheme(g.map.theme);
    app.ui.setHint('');
    document.getElementById('btn-exit-demo').classList.remove('hidden');
    this.cx = window.innerWidth * 0.64; this.cy = window.innerHeight * 0.56;
    this.el.classList.add('hidden');
    this.el.classList.remove('down', 'drag', 'click');
    app.ui.log(`实战演示 · ${d.title}`, 'route');
    this.update(0);
  }

  stop() {
    if (!this.active) return;
    this.active = false;
    this.el.classList.add('hidden');
    this.subEl.classList.add('hidden');
    document.getElementById('btn-exit-demo').classList.add('hidden');
    this.app.cancelAct(true);
  }

  down(on) { this.el.classList.toggle('down', on); this.el.classList.toggle('drag', on); }
  ripple() { const e = this.el; e.classList.remove('click'); void e.offsetWidth; e.classList.add('click'); }

  _cam(t) {
    const d = this.cur, app = this.app, sc = app.scene;
    const ks = d.cam;
    let a = ks[0], b = ks[ks.length - 1];
    for (let i = 0; i < ks.length - 1; i++) if (t >= ks[i].t && t <= ks[i + 1].t) { a = ks[i]; b = ks[i + 1]; break; }
    if (t <= ks[0].t) b = a;
    if (t >= ks[ks.length - 1].t) a = b;
    const resolve = (k) => {
      if (k.def) { const c = sc.defaultCam; return { x: c.target.x, z: c.target.z, dist: c.dist, yaw: c.yaw, pitch: c.pitch }; }
      const g = app.game;
      const cell = typeof k.cell === 'function' ? k.cell(app) : k.cell;
      return { x: cell[0] - (g.cols - 1) / 2, z: cell[1] - (g.rows - 1) / 2, dist: k.dist ?? 14, yaw: k.yaw ?? 0, pitch: k.pitch ?? 0.95 };
    };
    const A = resolve(a), B = resolve(b);
    let k = b.t > a.t ? Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t))) : 1;
    k = k * k * (3 - 2 * k);
    const L = (p, q) => p + (q - p) * k;
    sc.setCamera({ target: { x: L(A.x, B.x), y: 0, z: L(A.z, B.z) }, yaw: L(A.yaw, B.yaw), pitch: L(A.pitch, B.pitch), dist: L(A.dist, B.dist) }, true);
  }

  update(dt) {
    if (!this.active) return;
    const d = this.cur, app = this.app;
    this.t += dt;
    const t1 = this.t;
    this._cam(t1);
    for (const it of d.script) {
      if (it.act) {
        if (!it._done && t1 >= it.t) { it._done = true; it.act(app, this); }
      } else if (it.to && !it._done && t1 >= it.t) {
        if (!it._from) it._from = { x: this.cx, y: this.cy };
        const k = Math.min(1, (t1 - it.t) / it.d);
        const e = k * k * (3 - 2 * k);
        const p = it.to(app, this);
        this.cx = it._from.x + (p.x - it._from.x) * e;
        this.cy = it._from.y + (p.y - it._from.y) * e;
        this.el.classList.remove('hidden');
        app.pointerMove(this.cx, this.cy);
        if (k >= 1) it._done = true;
      }
    }
    this.el.style.transform = `translate(${this.cx.toFixed(1)}px, ${this.cy.toFixed(1)}px)`;
    let sub = '';
    for (const s of d.subs) if (t1 >= s[0] && t1 < s[1]) sub = s[2];
    app.ui.setSubtitle(sub);
    if (t1 >= d.duration) {
      this.endT += dt;
      if (this.endT > 0.2) app.ui.setSubtitle('演示结束 · 即将返回主菜单');
      if (this.endT > 2.6 && !app.exportMode) app.exitDemo();
    }
  }
}
