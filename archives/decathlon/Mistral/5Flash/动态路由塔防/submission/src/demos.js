// 三段实战演示：编排好的局面 + 时间线，在游戏自身逻辑上实时演出。
import { STEP, debugSpawn, debugPlaceTower, logMsg, stepGame } from './game.js';

// 解析光标目标：{el} DOM 元素中心 / {cell:[x,y]} 地图格 / {xy:[x,y]} 像素 / {towerType} 塔体
function resolveTarget(ctx, spec) {
  if (!spec) return null;
  if (spec.el) {
    const el = document.querySelector(spec.el);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }
  const g = ctx.getGame();
  if (spec.cell) {
    const w = g.grid.cellToWorld(spec.cell[0], spec.cell[1]);
    const p = ctx.scene.worldToScreen(w.x, ctx.scene.groundHeight(g, spec.cell[0], spec.cell[1]) + 0.4, w.z);
    return { x: p.x, y: p.y };
  }
  if (spec.towerType) {
    const t = g.towers.find(t => t.type === spec.towerType);
    if (!t) return null;
    const w = g.grid.cellToWorld(t.x, t.y);
    const p = ctx.scene.worldToScreen(w.x, ctx.scene.groundHeight(g, t.x, t.y) + 0.05, w.z);
    return { x: p.x, y: p.y };
  }
  if (spec.xy) return { x: spec.xy[0], y: spec.xy[1] };
  return null;
}

export class DemoController {
  constructor(def, ctx) {
    this.def = def;
    this.ctx = ctx;
    this.time = 0;
    this.fired = new Set();
    this.segs = [];
    this.cursor = { x: window.innerWidth / 2, y: window.innerHeight / 2, visible: false };
    ctx.input.demoActive = true;
    ctx.ui.setFakeCursor(this.cursor.x, this.cursor.y, false);
  }

  advance(realDt) { this.advanceTo(this.time + realDt); }

  advanceTo(target) {
    let guard = 0;
    while (this.time < target - 1e-9 && guard++ < 200000) {
      const dt = Math.min(STEP, target - this.time);
      this.stepOnce(dt);
    }
  }

  stepOnce(dt) {
    const prev = this.time;
    this.time += dt;
    for (const ev of this.def.timeline) {
      if (!this.fired.has(ev) && ev.t > prev + 1e-9 && ev.t <= this.time + 1e-9) {
        this.fired.add(ev);
        ev.fn(this);
      }
    }
    const g = this.ctx.getGame();
    if (g && !g.over) stepGame(g, dt);
    this.ctx.scene.updateCamera(this.time);
    this._updateCursor();
  }

  _updateCursor() {
    let x = this.cursor.x, y = this.cursor.y, visible = this.cursor.visible;
    for (const s of this.segs) {
      // 每帧重新解析目标像素，跟随镜头移动
      const to = s.spec ? (resolveTarget(this.ctx, s.spec) ?? { x: s.x1, y: s.y1 }) : { x: s.x1, y: s.y1 };
      s.x1 = to.x; s.y1 = to.y;
      if (this.time >= s.t0 && this.time <= s.t1) {
        const k = (this.time - s.t0) / Math.max(1e-6, s.t1 - s.t0);
        const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
        x = s.x0 + (s.x1 - s.x0) * e;
        y = s.y0 + (s.y1 - s.y0) * e;
        visible = true;
        break;
      } else if (this.time > s.t1) {
        x = s.x1; y = s.y1;
        if (s.visible !== undefined) visible = s.visible;
      }
    }
    this.cursor.x = x; this.cursor.y = y; this.cursor.visible = visible;
    this.ctx.ui.setFakeCursor(x, y, visible);
    const input = this.ctx.input;
    if (input.mode === 'cardDrag' || input.mode === 'facing' || input.mode === 'itemTarget') {
      input.demoMove(x, y);
    }
  }

  // ---- 时间线辅助 ----
  say(text) { this.ctx.ui.subtitle(text); }
  moveTo(spec, dur = 0.8) {
    const p = resolveTarget(this.ctx, spec);
    if (!p) return;
    this.segs.push({ t0: this.time, t1: this.time + dur, x0: this.cursor.x, y0: this.cursor.y, x1: p.x, y1: p.y, spec, visible: true });
  }
  showCursor(v) {
    this.cursor.visible = v;
    this.segs.push({ t0: this.time, t1: this.time + 0.01, x0: this.cursor.x, y0: this.cursor.y, x1: this.cursor.x, y1: this.cursor.y, visible: v });
    this.ctx.ui.setFakeCursor(this.cursor.x, this.cursor.y, v);
  }
  click(spec) {
    const p = resolveTarget(this.ctx, spec) ?? { x: this.cursor.x, y: this.cursor.y };
    this.segs.push({ t0: this.time, t1: this.time + 0.01, x0: p.x, y0: p.y, x1: p.x, y1: p.y, spec, visible: true });
    this.cursor.x = p.x; this.cursor.y = p.y; this.cursor.visible = true;
    this.ctx.ui.setFakeCursor(p.x, p.y, true);
    this.ctx.ui.fakeClick(p.x, p.y);
    this.ctx.input.demoClick(p.x, p.y);
  }
  clickEl(selector) {
    const p = resolveTarget(this.ctx, { el: selector });
    if (p) {
      this.segs.push({ t0: this.time, t1: this.time + 0.01, x0: p.x, y0: p.y, x1: p.x, y1: p.y, visible: true });
      this.cursor.x = p.x; this.cursor.y = p.y;
      this.ctx.ui.setFakeCursor(p.x, p.y, true);
      this.ctx.ui.fakeClick(p.x, p.y);
    }
    const el = document.querySelector(selector);
    if (el) el.click();
  }
  pressCard(type, spec) {
    const p = resolveTarget(this.ctx, spec);
    if (p) this.ctx.input.demoPressCard(type, p.x, p.y);
  }
  release(spec) {
    // release 使用当前拖拽状态中的格子（由 demoMove 持续更新），事件坐标仅用于光标
    const p = resolveTarget(this.ctx, spec) ?? { x: this.cursor.x, y: this.cursor.y };
    this.segs.push({ t0: this.time, t1: this.time + 0.01, x0: p.x, y0: p.y, x1: p.x, y1: p.y, spec, visible: true });
    this.ctx.input.demoRelease(p.x, p.y);
  }
  focusCell(cell, radius = 15, dur = 1.2) {
    const g = this.ctx.getGame();
    const w = g.grid.cellToWorld(cell[0], cell[1]);
    this.ctx.scene.focusOn(w.x, w.z, radius, dur);
  }
  focusEnemy(type, radius = 15, dur = 1.2) {
    const g = this.ctx.getGame();
    const e = g.enemies.find(e => e.type === type) ?? g.enemies.find(e => e.boss);
    if (e) this.ctx.scene.focusOn(e.x, e.z, radius, dur);
  }
  focusDefault() { this.ctx.scene.setDefaultView(); }
  act(name, ...args) { this.ctx.actions[name](...args); }
  spawn(type, entrance, progress) { this.ctx.actions.demoSpawn(type, entrance, progress); }
}

// ================= 演示定义 =================
export const DEMO_DEFS = {
  'demo-1': {
    id: 'demo-1',
    title: '实战演示一 · 分段取舍',
    mapId: 'map1',
    seed: 20240501,
    duration: 18,
    compute: 420,
    intel: 90,
    setup(game, ctx) {
      // 预置防线
      debugPlaceTower(game, 'firewall', 6, 7, { level: 2 });
      debugPlaceTower(game, 'honeypot', 11, 8, { level: 2, branch: 'a' });
      debugPlaceTower(game, 'interceptor', 14, 2, { facing: -Math.PI / 2, level: 2, branch: 'b' });
      debugPlaceTower(game, 'sandbox', 10, 9);
      debugPlaceTower(game, 'repair', 14, 10);
      debugPlaceTower(game, 'firewall', 13, 10, { level: 2 });
      // 战场上的敌人
      debugSpawn(game, 'worm', 'A', { progress: 0.12 });
      debugSpawn(game, 'worm', 'A', { progress: 0.24 });
      debugSpawn(game, 'trojan', 'A', { progress: 0.18 });
      debugSpawn(game, 'worm', 'B', { progress: 0.35 });
      debugSpawn(game, 'worm', 'B', { progress: 0.52 });
      debugSpawn(game, 'flood', 'B', { progress: 0.6 });
      debugSpawn(game, 'ransom', 'A', { progress: 0.45 });
      // 让防线先承受一些压力
      const fw = game.towers.find(t => t.type === 'firewall' && t.x === 13);
      if (fw) fw.hp = fw.maxHp * 0.55;
      logMsg(game, '演示局面已就绪：A、B 两路来袭，西边界节点待命。', 'sys');
    },
    timeline: [
      { t: 0.2, fn: (c) => { c.say('演示一 · 分段取舍 —— 隔离西边界节点，观察 A 入口的改道'); c.focusDefault(); c.showCursor(true); } },
      { t: 1.6, fn: (c) => { c.focusCell([5, 8], 20, 1.4); c.say('A「门户网站」的流量正经西边界节点涌入 DMZ'); } },
      { t: 3.0, fn: (c) => { c.say('玩家从部署栏拖出「网闸」，拖向西边界节点'); c.moveTo({ el: '.card[data-type="gap"]' }, 0.9); } },
      { t: 4.0, fn: (c) => { c.pressCard('gap', { el: '.card[data-type="gap"]' }); } },
      { t: 4.2, fn: (c) => { c.moveTo({ cell: [2, 7] }, 1.5); } },
      { t: 5.9, fn: (c) => { c.say('拖动预览：隔离后 A 将改走办公网段，经 DMZ 互联与 B 汇流'); } },
      { t: 7.2, fn: (c) => { c.release({ cell: [2, 7] }); c.say('确认隔离！西边界节点不通，场上敌人从当前位置重新寻路'); } },
      { t: 8.0, fn: (c) => { c.focusCell([5, 10], 20, 1.6); } },
      { t: 8.6, fn: (c) => { c.say('办公网段的敌人掉头南下，经旧链路侧重新汇入核心方向'); } },
      { t: 10.0, fn: (c) => { c.spawn('worm', 'A', 0.05); c.spawn('worm', 'A', 0.1); } },
      { t: 11.5, fn: (c) => { c.focusCell([11, 9], 19, 1.4); c.say('蜜罐与沙箱在汇流处继续消耗来袭流量'); } },
      { t: 10.2, fn: (c) => { c.spawn('fakeap', 'A', 0); c.say('伪热点从无线层直飞核心，只能依靠拦截器拦截'); } },
      { t: 13.5, fn: (c) => { c.spawn('trojan', 'B', 0.3); c.say('新的木马混入正常封装数据包中'); } },
      { t: 15.5, fn: (c) => { c.focusDefault(); c.say('改道完成：A 与 B 汇流，守方重新收缩防线'); } },
      { t: 17.2, fn: (c) => { c.say('演示结束 · 分段取舍'); } },
    ],
  },

  'demo-2': {
    id: 'demo-2',
    title: '实战演示二 · 旁路直通',
    mapId: 'map2',
    seed: 20240502,
    duration: 20,
    compute: 420,
    intel: 90,
    setup(game, ctx) {
      // 网闸隔离汇聚节点：C、B 被导向数据中心 X
      const gap = debugPlaceTower(game, 'gap', 21, 7);
      game.__demoGapId = gap.ok ? gap.tower.id : null;
      debugPlaceTower(game, 'interceptor', 20, 10, { facing: Math.PI / 2, level: 2, branch: 'a' });
      debugPlaceTower(game, 'interceptor', 12, 10, { facing: Math.PI / 2 });
      debugPlaceTower(game, 'sandbox', 5, 10);
      debugPlaceTower(game, 'repair', 19, 14);
      debugPlaceTower(game, 'firewall', 13, 11, { level: 2 });
      debugPlaceTower(game, 'firewall', 4, 11);
      debugPlaceTower(game, 'honeypot', 21, 11);
      debugPlaceTower(game, 'interceptor', 7, 14, { facing: Math.PI / 2, level: 2, branch: 'b' });
      debugPlaceTower(game, 'firewall', 8, 15, { level: 2 });
      // 洪峰中的敌人
      debugSpawn(game, 'flood', 'B', { progress: 0.62 });
      debugSpawn(game, 'flood', 'C', { progress: 0.55 });
      debugSpawn(game, 'flood', 'B', { progress: 0.45 });
      debugSpawn(game, 'worm', 'A', { progress: 0.3 });
      debugSpawn(game, 'worm', 'A', { progress: 0.45 });
      debugSpawn(game, 'worm', 'B', { progress: 0.3 });
      debugSpawn(game, 'worm', 'C', { progress: 0.35 });
      debugSpawn(game, 'trojan', 'A', { progress: 0.5 });
      debugSpawn(game, 'ransom', 'C', { progress: 0.4 });
      debugSpawn(game, 'packer', 'B', { progress: 0.25 });
      const fw = game.towers.find(t => t.type === 'firewall' && t.x === 13);
      if (fw) fw.hp = fw.maxHp * 0.6;
      const gapT = game.towers.find(t => t.id === game.__demoGapId);
      if (gapT) gapT.hp = gapT.maxHp * 0.35;
      logMsg(game, '演示局面已就绪：洪峰中，汇聚节点被网闸隔离，C、B 正被导向数据中心 X。', 'sys');
    },
    timeline: [
      { t: 0.2, fn: (c) => { c.say('演示二 · 旁路直通 —— 洪峰中网闸被冲垮，路线改回原数据中心'); c.focusDefault(); c.showCursor(true); } },
      { t: 1.4, fn: (c) => { c.focusCell([20, 8], 20, 1.4); c.say('洪泛团正冲击汇聚节点上的网闸'); } },
      { t: 3.2, fn: (c) => { c.say('网闸耐久告急，节点隔离岌岌可危'); } },
      { t: 5.2, fn: (c) => { c.act('demoSmashTower', c.ctx.getGame().__demoGapId); c.say('网闸被冲垮！节点旁路直通 —— C、B 的路线改回数据中心 Y'); } },
      { t: 6.2, fn: (c) => { c.focusCell([21, 12], 21, 1.6); } },
      { t: 7.2, fn: (c) => { c.say('玩家同时在 A 的路线上投下「协议降级」'); c.moveTo({ el: '.card[data-item="downgrade"]' }, 0.8); } },
      { t: 8.1, fn: (c) => { c.clickEl('.card[data-item="downgrade"]'); } },
      { t: 8.4, fn: (c) => { c.moveTo({ cell: [4, 11] }, 1.1); } },
      { t: 9.3, fn: (c) => { c.say('瞄准 A 路线上的链路，确认投放'); } },
      { t: 9.9, fn: (c) => { c.click({ cell: [4, 11] }); c.say('协议降级生效：A 路线敌人减速，伪装的木马显形'); } },
      { t: 11.0, fn: (c) => { c.focusCell([6, 12], 20, 1.5); } },
      { t: 12.0, fn: (c) => { c.spawn('fakeap', 'B', 0); c.say('伪热点从无线层直飞数据中心，只有拦截器能拦截'); } },
      { t: 12.5, fn: (c) => { c.spawn('worm', 'A', 0.15); c.spawn('trojan', 'A', 0.2); c.spawn('flood', 'C', 0.5); } },
      { t: 14.0, fn: (c) => { c.focusCell([18, 13], 20, 1.5); c.say('改道后的 C、B 洪流涌向数据中心 Y，拦截器开火'); } },
      { t: 16.0, fn: (c) => { c.spawn('flood', 'C', 0.55); c.spawn('ransom', 'B', 0.55); c.spawn('worm', 'B', 0.45); c.say('洪峰仍在持续，守方以减速与火力迟滞推进'); } },
      { t: 18.0, fn: (c) => { c.focusDefault(); c.say('改道与降级联合奏效，洪峰被迟滞'); } },
      { t: 19.2, fn: (c) => { c.say('演示结束 · 旁路直通'); } },
    ],
  },

  'demo-3': {
    id: 'demo-3',
    title: '实战演示三 · 蛰影现身',
    mapId: 'map3',
    seed: 20240503,
    duration: 20,
    compute: 420,
    intel: 90,
    setup(game, ctx) {
      debugPlaceTower(game, 'repair', 12, 14, { level: 2 });
      debugPlaceTower(game, 'interceptor', 14, 14, { facing: Math.PI, level: 2, branch: 'b' });
      debugPlaceTower(game, 'sandbox', 10, 16, { level: 2 });
      debugPlaceTower(game, 'interceptor', 7, 9, { facing: Math.PI / 2, level: 2, branch: 'b' });
      debugPlaceTower(game, 'interceptor', 16, 9, { facing: Math.PI / 2, level: 2, branch: 'a' });
      debugPlaceTower(game, 'sandbox', 9, 6);
      debugPlaceTower(game, 'firewall', 8, 10, { level: 2 });
      debugPlaceTower(game, 'firewall', 17, 10);
      debugPlaceTower(game, 'honeypot', 8, 11);
      debugPlaceTower(game, 'firewall', 8, 15, { level: 2 });
      // Boss：蛰影，生命 40%（提权阶段）
      const boss = debugSpawn(game, 'zhieying', 'A', {});
      if (boss) {
        boss.hp = boss.maxHp * 0.40;
        boss.baseSpeed = 0.5; // 演示中蛰影被压制在运维环外
        boss.specialCd = 2.5;
        boss.spawnCd = 4;
        game.__demoBossId = boss.id;
      }
      debugSpawn(game, 'worm', 'A', { progress: 0.2 });
      debugSpawn(game, 'worm', 'B', { progress: 0.3 });
      debugSpawn(game, 'worm', 'C', { progress: 0.25 });
      debugSpawn(game, 'trojan', 'C', { progress: 0.4 });
      debugSpawn(game, 'ransom', 'B', { progress: 0.35 });
      debugSpawn(game, 'ransom', 'A', { progress: 0.5 });
      debugSpawn(game, 'flood', 'C', { progress: 0.45 });
      debugSpawn(game, 'packer', 'B', { progress: 0.2 });
      debugSpawn(game, 'fakeap', 'A', {});
      debugSpawn(game, 'fakeap', 'C', {});
      // 让修复进程有目标可治
      for (const t of game.towers) {
        if (t.type === 'firewall') t.hp = t.maxHp * 0.5;
        if (t.x === 14 && t.y === 14) { t.hp = t.maxHp * 0.45; t.encrypted = 8; }
        if (t.x === 10 && t.y === 16) t.hp = t.maxHp * 0.6;
      }
      const fw = game.towers.find(t => t.type === 'firewall' && t.x === 8);
      if (fw) fw.encrypted = 6;
      logMsg(game, '演示局面已就绪：蛰影已潜入运维环，防线承压。', 'sys');
    },
    timeline: [
      { t: 0.2, fn: (c) => { c.say('演示三 · 蛰影现身 —— 核心威胁进入「破坏」阶段'); c.focusDefault(); c.showCursor(true); } },
      { t: 1.2, fn: (c) => { c.focusEnemy('zhieying', 20, 1.4); c.say('蛰影正沿运维环逼近过程控制核心'); } },
      { t: 2.8, fn: (c) => { c.act('demoSetBossHp', 0.30); c.say('蛰影生命降至阈值 —— 进入「破坏」阶段！'); } },
      { t: 4.0, fn: (c) => { c.say('注意地面预警标记：蛰影正在锁死前方一段运维环'); } },
      { t: 6.5, fn: (c) => { c.focusCell([12, 12], 22, 1.5); } },
      { t: 8.2, fn: (c) => { c.say('运维环被锁死！各入口路线重新收敛'); c.focusDefault(); } },
      { t: 9.6, fn: (c) => { c.say('玩家选中修复进程，准备释放「冗余切换」'); c.moveTo({ towerType: 'repair' }, 0.9); } },
      { t: 10.6, fn: (c) => { c.click({ towerType: 'repair' }); } },
      { t: 11.4, fn: (c) => { c.focusCell([12, 13], 18, 1.2); c.moveTo({ el: '#sp-body [data-act="skill"]' }, 0.7); } },
      { t: 12.3, fn: (c) => { c.clickEl('#sp-body [data-act="skill"]'); c.say('「冗余切换」释放：友塔获得护盾，加密被解除'); } },
      { t: 13.5, fn: (c) => { c.spawn('trojan', 'A', 0.15); c.spawn('worm', 'C', 0.1); } },
      { t: 15.0, fn: (c) => { c.focusEnemy('zhieying', 20, 1.4); c.say('护盾下的防线顶住勒索者的远程压制'); } },
      { t: 17.0, fn: (c) => { c.focusDefault(); c.say('关键节点守住，蛰影被压制在运维环外'); } },
      { t: 19.0, fn: (c) => { c.say('演示结束 · 蛰影现身'); } },
    ],
  },
};
