// ============ 三段实战演示 (在游戏自身逻辑上实时演出, 时间轴驱动, 确定性) ============
// tl 动作: spawn / deploy / item / selectTower / skill / bossHp / cursorTo(card|cell) / grab / drop /
//          click / subtitle / cam / speed / toast / wait
export const DEMOS = [
  {
    id: 'demo-1', name: '演示一 · 分段取舍', sub: 'SEGMENT TRADE-OFF · 分段内网', mapIdx: 0, dur: 18,
    desc: '把网闸拖到西边界节点，预览中入口 A 折向 DMZ 互联与 B 汇流，确认后办公网段的敌人掉头。',
    setup(s) {
      s.power = 9999; s.intel = 999;
      s.deployTower('firewall', 1, 6);            // A 路上的防火墙
      s.deployTower('firewall', 2, 9);            // 汇流处防火墙
      s.deployTower('interceptor', 5, 5, Math.PI / 2);  // 朝南
      s.deployTower('sandbox', 10, 5);
      s.deployTower('fixer', 8, 6);
      s.deployTower('honeypot', 3, 9);
      s.readyT = 999; // 不自动出波, 由脚本控制
    },
    tl: [
      { t: 0.4, act: 'subtitle', text: '分段内网 · 办公网段告警: 入口 A、B 出现混合威胁流量', dur: 3 },
      { t: 0.6, act: 'spawn', type: 'worm', e: 'A' }, { t: 1.2, act: 'spawn', type: 'worm', e: 'A' },
      { t: 1.8, act: 'spawn', type: 'worm', e: 'A' }, { t: 2.4, act: 'spawn', type: 'trojan', e: 'A' },
      { t: 2.0, act: 'spawn', type: 'worm', e: 'B' }, { t: 2.8, act: 'spawn', type: 'worm', e: 'B' },
      { t: 3.6, act: 'spawn', type: 'trojan', e: 'B' },
      { t: 3.0, act: 'cursorTo', card: 'gateway', dur: 1.0, grab: true },
      { t: 4.1, act: 'cursorTo', cell: [1, 8], dur: 1.3, preview: true },
      { t: 5.5, act: 'subtitle', text: '拖到西边界节点: 预览显示 A 将折向 DMZ 互联, 与 B 汇流', dur: 3.2 },
      { t: 5.6, act: 'drop' },
      { t: 6.0, act: 'dropToast', good: '西边界节点已隔离 —— A 路线改走 DMZ 互联', bad: '隔离未生效' },
      { t: 6.2, act: 'cam', to: { tx: -8.5, tz: -1, dist: 13, phi: 0.75 }, dur: 1.6 },
      { t: 7.5, act: 'spawn', type: 'ransom', e: 'A' }, { t: 9.0, act: 'spawn', type: 'worm', e: 'A' },
      { t: 9.5, act: 'spawn', type: 'flood', e: 'B' },
      { t: 8.0, act: 'subtitle', text: '确认隔离: 办公网段的敌人在原地掉头, 沿 DMZ 互联绕行', dur: 3.4 },
      { t: 11.5, act: 'cam', to: { tx: 0, tz: 0, dist: 30, phi: 0.86 }, dur: 1.6 },
      { t: 12.0, act: 'subtitle', text: '勒索者远程加密了前线防火墙; 汇流口防线交战胶着', dur: 3.4 },
      { t: 16.5, act: 'subtitle', text: '演示结束: 改道成功牵制了入口 A 的攻势', dur: 2.5 },
    ],
  },
  {
    id: 'demo-2', name: '演示二 · 旁路直通', sub: 'BYPASS · 骨干流域洪峰', mapIdx: 1, dur: 20,
    desc: '洪峰中洪泛团冲垮汇聚节点上的网闸，C、B 改回原数据中心; 玩家同时在 A 路线上投下协议降级。',
    setup(s) {
      s.power = 9999; s.intel = 999;
      s.deployTower('gateway', 12, 10);           // 汇聚节点 H 预先隔离 → C/B 走 Y
      s.deployTower('firewall', 13, 10);
      s.deployTower('firewall', 11, 10);
      s.deployTower('interceptor', 9, 12, Math.PI);   // 朝西
      s.deployTower('sandbox', 6, 12);
      s.deployTower('fixer', 16, 12);
      s.deployTower('honeypot', 14, 9);
      s.readyT = 999;
    },
    tl: [
      { t: 0.4, act: 'subtitle', text: '骨干流域 · 洪峰: 三个入口同时大量出兵, 汇聚节点已隔离', dur: 3 },
      { t: 0.6, act: 'spawn', type: 'worm', e: 'A' }, { t: 1.1, act: 'spawn', type: 'worm', e: 'A' },
      { t: 1.6, act: 'spawn', type: 'trojan', e: 'A' }, { t: 2.1, act: 'spawn', type: 'worm', e: 'A' },
      { t: 1.0, act: 'spawn', type: 'worm', e: 'C' }, { t: 1.8, act: 'spawn', type: 'worm', e: 'C' },
      { t: 2.6, act: 'spawn', type: 'worm', e: 'B' }, { t: 3.4, act: 'spawn', type: 'trojan', e: 'B' },
      { t: 2.2, act: 'spawn', type: 'flood', e: 'C' },
      { t: 5.2, act: 'spawn', type: 'flood', e: 'B' },
      { t: 5.0, act: 'subtitle', text: '洪泛团正在冲击汇聚节点上的网闸…', dur: 3 },
      { t: 6.5, act: 'cam', to: { tx: 0.5, tz: 3, dist: 14, phi: 0.7 }, dur: 1.6 },
      { t: 9.5, act: 'toast', text: '网闸被冲垮! 节点旁路直通 —— C、B 路线改回数据中心 X', cls: 'warn' },
      { t: 10.0, act: 'subtitle', text: '旁路直通: C、B 改回原数据中心; A 路线上投下协议降级', dur: 3.4 },
      { t: 10.2, act: 'cursorTo', itemCard: 'downgrade', dur: 1.0, grab: true },
      { t: 11.3, act: 'cursorTo', cell: [3, 6], dur: 1.2, preview: true },
      { t: 12.6, act: 'drop' },
      { t: 12.8, act: 'dropToast', good: '协议降级生效: 该片链路变为旧协议, 敌人减速、木马显形', bad: '协议降级未生效' },
      { t: 13.0, act: 'cam', to: { tx: -6, tz: 1, dist: 16, phi: 0.8 }, dur: 1.8 },
      { t: 14.0, act: 'spawn', type: 'ransom', e: 'A' }, { t: 15.0, act: 'spawn', type: 'hotspot', e: 'B' },
      { t: 16.5, act: 'cam', to: { tx: 0, tz: 0, dist: 30, phi: 0.86 }, dur: 1.6 },
      { t: 17.0, act: 'subtitle', text: '演示结束: 旁路直通与协议降级改变了局部战况', dur: 2.8 },
    ],
  },
  {
    id: 'demo-3', name: '演示三 · 蛰影现身', sub: 'THE STALKER · 气隙深层第 16 波', mapIdx: 2, dur: 20,
    desc: '蛰影锁死前方一段运维环，各入口路线重新收敛; 玩家选中修复进程释放冗余切换。',
    setup(s) {
      s.power = 9999; s.intel = 999;
      s.deployTower('fixer', 6, 11);
      s.deployTower('interceptor', 17, 11, Math.PI / 2);
      s.deployTower('firewall', 4, 7);
      s.deployTower('sandbox', 17, 9);
      s.deployTower('honeypot', 6, 9);
      s.readyT = 999;
    },
    tl: [
      { t: 0.4, act: 'subtitle', text: '气隙深层 · 第 16 波: 蛰影现身, 潜伏阶段需检测才能锁定', dur: 3.2 },
      { t: 0.8, act: 'spawn', type: 'boss3', e: 'B' },
      { t: 1.5, act: 'spawn', type: 'trojan', e: 'A' }, { t: 2.3, act: 'spawn', type: 'worm', e: 'A' },
      { t: 2.0, act: 'spawn', type: 'worm', e: 'C' }, { t: 2.8, act: 'spawn', type: 'trojan', e: 'C' },
      { t: 3.5, act: 'cam', to: { tx: 0, tz: 3, dist: 15, phi: 0.72 }, dur: 1.6 },
      { t: 5.0, act: 'subtitle', text: '沙箱检测到潜伏目标并显形; 蛰影进入「提权」阶段', dur: 3.2 },
      { t: 5.2, act: 'bossHp', frac: 0.64 },
      { t: 8.0, act: 'spawn', type: 'trojan', e: 'A' }, { t: 8.6, act: 'spawn', type: 'worm', e: 'C' },
      { t: 9.0, act: 'subtitle', text: '「破坏」阶段: 蛰影锁死前方一段运维环, 各入口路线重新收敛!', dur: 3.4 },
      { t: 9.2, act: 'bossHp', frac: 0.32 },
      { t: 11.5, act: 'toast', text: '运维环被锁死 —— 入侵流量在两侧狭窄通道间转移', cls: 'warn' },
      { t: 12.0, act: 'cursorTo', cell: [6, 11], dur: 1.2, click: true },
      { t: 13.6, act: 'subtitle', text: '选中修复进程, 释放「冗余切换」为友塔提供护盾并解除加密', dur: 3.4 },
      { t: 13.8, act: 'cursorTo', panelBtn: 'skill', dur: 1.2, click: true },
      { t: 14.6, act: 'toast', text: '冗余切换生效: 范围内友塔获得护盾, 加密解除', cls: 'good' },
      { t: 14.8, act: 'cam', to: { tx: -6, tz: 2, dist: 13, phi: 0.75 }, dur: 1.5 },
      { t: 17.5, act: 'cam', to: { tx: 0, tz: 0, dist: 30, phi: 0.86 }, dur: 1.5 },
      { t: 18.0, act: 'subtitle', text: '演示结束: 锁死改道 + 冗余切换稳住了两翼防线', dur: 2.5 },
    ],
  },
];

// ---------- 演示执行器 ----------
export class DemoRunner {
  constructor(game, def) {
    this.game = game;
    this.def = def;
    this.sim = game.sim;
    this.t = 0;
    this.fired = new Set();
    this.cursor = { x: 0.5, y: 0.9, dragging: null, previewCell: null };
    this.camAnim = null;
    this.subT = 0;
    this.tl = def.tl.slice().sort((a, b) => a.t - b.t);
  }
  // 推进固定步长
  step(dt) {
    const s = this.sim;
    const prev = this.t;
    this.t += dt;
    s.step(dt);
    for (let i = 0; i < this.tl.length; i++) {
      const a = this.tl[i];
      if (a.t > prev && a.t <= this.t) this.fire(a);
    }
    this.updateCursor(dt);
    if (this.camAnim) {
      const c = this.camAnim;
      c.k += dt / c.dur;
      const k = Math.min(1, c.k);
      const r = this.game.renderer;
      for (const key in c.to) r.cam[key] = c.from[key] + (c.to[key] - c.from[key]) * (k * k * (3 - 2 * k));
      if (k >= 1) this.camAnim = null;
    } else {
      // 无关键帧时: 镜头平滑跟随主要战斗区域(敌人质心)
      const r = this.game.renderer;
      const es = this.sim.enemies.filter(e => !e.dead);
      if (es.length) {
        let cx = 0, cz = 0;
        for (const e of es) { cx += e.px; cz += e.pz; }
        cx /= es.length; cz /= es.length;
        const wx = cx - this.sim.W / 2 + 0.5, wz = cz - this.sim.H / 2 + 0.5;
        const g = Math.min(1, dt * 0.8);
        r.cam.tx += (wx - r.cam.tx) * g;
        r.cam.tz += (wz - r.cam.tz) * g;
      }
    }
  }
  fire(a) {
    const g = this.game, s = this.sim, r = g.renderer, ui = g.ui;
    switch (a.act) {
      case 'spawn': s.spawnEnemy(a.type, a.e); break;
      case 'deploy': {
        const res = s.deployTower(a.type, a.x, a.z, a.facing || 0);
        if (!res.ok) ui.toast(res.msg, 'bad');
        else { g.audio.deploy(); ui.toast(`${res.tower.def.name} 已部署`, 'good'); }
        break;
      }
      case 'item': {
        const res = s.useItem(a.item, a.x, a.z);
        if (!res.ok) ui.toast(res.msg, 'bad');
        else g.audio.downgrade();
        break;
      }
      case 'bossHp': {
        const b = s.enemies.find(e => e.boss);
        if (b) b.hp = b.maxHp * a.frac;
        break;
      }
      case 'subtitle': ui.subtitle(a.text); this.subT = a.dur; break;
      case 'toast': ui.toast(a.text, a.cls || ''); break;
      case 'cam': {
        const from = { ...r.cam };
        this.camAnim = { from, to: a.to, dur: a.dur || 1.5, k: 0 };
        break;
      }
      case 'cursorTo': {
        let fx = a.fx, fy = a.fy;
        if (a.card) { const p = this.cardPos(a.card); fx = p[0]; fy = p[1]; }
        if (a.itemCard) { const p = this.itemCardPos(a.itemCard); fx = p[0]; fy = p[1]; }
        if (a.cell) { const p = this.cellScreen(a.cell[0], a.cell[1]); fx = p[0]; fy = p[1]; this.pendingCell = { x: a.cell[0], z: a.cell[1] }; }
        else this.pendingCell = null;
        if (a.panelBtn) { const p = this.panelBtnPos(a.panelBtn); if (p) { fx = p[0]; fy = p[1]; } else { fx = 0.5; fy = 0.8; } }
        if (!isFinite(fx) || !isFinite(fy)) { fx = 0.5; fy = 0.8; }
        this.cursorMove = { fx, fy, t0: this.t, dur: a.dur || 1 };
        this.cursorGrab = a.grab ? (a.card || a.itemCard) : null;
        this.cursorPreview = a.preview ? a.cell : null;
        this.cursorClick = a.click || null;
        break;
      }
      case 'grab': this.cursor.dragging = a.card; break;
      case 'drop': this.doDrop(); break;
      case 'dropToast': {
        const ok = this.lastDrop && this.lastDrop.ok;
        ui.toast(ok ? a.good : (a.bad || '操作未生效'), ok ? 'good' : 'bad');
        break;
      }
    }
  }
  cardPos(type) {
    const c = document.querySelector(`.tcard[data-type="${type}"]`);
    const r = c.getBoundingClientRect();
    return [(r.left + r.width / 2) / innerWidth, (r.top + r.height / 2) / innerHeight];
  }
  itemCardPos(id) {
    const c = document.querySelector(`.item-card[data-item="${id}"]`);
    const r = c.getBoundingClientRect();
    return [(r.left + r.width / 2) / innerWidth, (r.top + r.height / 2) / innerHeight];
  }
  cellScreen(x, z) {
    return this.game.renderer.projectCell(x, z) || [0.5, 0.5];
  }
  panelBtnPos(act) {
    const b = document.querySelector(`#hud-select [data-act="${act}"]`);
    if (!b) return null;
    const r = b.getBoundingClientRect();
    return [(r.left + r.width / 2) / innerWidth, (r.top + r.height / 2) / innerHeight];
  }
  updateCursor(dt) {
    const cur = this.cursor;
    if (this.cursorMove) {
      const m = this.cursorMove;
      const k = Math.min(1, (this.t - m.t0) / m.dur);
      const sx = (this._sx ?? m.fx), sy = (this._sy ?? m.fy);
      cur.x = sx + (m.fx - sx) * k;
      cur.y = sy + (m.fy - sy) * k;
      if (k >= 1) {
        this._sx = m.fx; this._sy = m.fy;
        if (this.cursorGrab) { cur.dragging = this.cursorGrab; this.cursorGrab = null; this.showDragGhost(cur.dragging); }
        if (this.cursorClick) {
          this.doClick();
          this.cursorClick = null;
        }
        this.cursorMove = null;
      }
    }
    // 虚拟鼠标 DOM
    const dc = document.getElementById('demo-cursor');
    dc.classList.remove('hidden');
    dc.style.left = (cur.x * innerWidth - 13) + 'px';
    dc.style.top = (cur.y * innerHeight - 13) + 'px';
    // 拖动预览
    if (cur.dragging && this.cursorPreview) {
      const cell = this.game.renderer.screenToCell(cur.x * innerWidth, cur.y * innerHeight);
      if (cell) {
        const s = this.sim;
        if (cur.dragging === 'isolator' || cur.dragging === 'gateway' || cur.dragging === 'firewall') {
          const pv = s.previewIsolate(cell.x, cell.z);
          if (pv.routes && pv.ok !== undefined && s.cell(cell.x, cell.z).type === 'N') this.game.renderer.setPreview(pv.routes, pv.ok);
          else this.game.renderer.hidePreview();
        } else if (cur.dragging === 'downgrade') {
          this.game.renderer.showRange(cell.x, cell.z, 2, 0xffc857);
        }
      }
    } else if (!this.cursorMove) {
      this.game.renderer.hidePreview();
    }
    if (this.subT > 0) { this.subT -= dt; if (this.subT <= 0) this.game.ui.subtitle(null); }
  }
  showDragGhost(kind) {
    let g = document.getElementById('drag-ghost');
    if (!g) { g = document.createElement('div'); g.id = 'drag-ghost'; document.body.appendChild(g); }
    const name = kind && (this.sim ? (kind.length > 3 ? { gateway: '网闸', firewall: '防火墙', downgrade: '协议降级', isolator: '应急隔离器' }[kind] : kind) : kind);
    g.textContent = name || kind;
    g.style.display = 'block';
  }
  hideDragGhost() { const g = document.getElementById('drag-ghost'); if (g) g.style.display = 'none'; this.game.renderer.hidePreview(); }
  doDrop() {
    const cur = this.cursor;
    const cell = this.pendingCell || this.game.renderer.screenToCell(cur.x * innerWidth, cur.y * innerHeight);
    this.pendingCell = null;
    const kind = cur.dragging;
    cur.dragging = null;
    this.hideDragGhost();
    if (!cell || !kind) { this.lastDrop = { ok: false }; return; }
    const s = this.sim, g = this.game;
    if (kind === 'downgrade' || kind === 'isolator' || kind === 'restore') {
      const res = s.useItem(kind, cell.x, cell.z);
      this.lastDrop = res;
      if (res.ok) { g.audio.downgrade(); } else { g.ui.toast(res.msg, 'bad'); g.audio.denied(); }
    } else {
      const res = s.deployTower(kind, cell.x, cell.z, kind === 'interceptor' ? Math.PI / 2 : 0);
      this.lastDrop = res;
      if (res.ok) { g.audio.deploy(); } else { g.ui.toast(res.msg, 'bad'); g.audio.denied(); }
    }
  }
  doClick() {
    const cur = this.cursor;
    const g = this.game;
    if (!isFinite(cur.x) || !isFinite(cur.y)) return;
    // 优先面板按钮
    const btn = document.elementFromPoint(cur.x * innerWidth, cur.y * innerHeight);
    if (btn && btn.dataset && btn.dataset.act) { btn.click(); this.pendingCell = null; return; }
    const cell = this.pendingCell || g.renderer.screenToCell(cur.x * innerWidth, cur.y * innerHeight);
    this.pendingCell = null;
    if (!cell) return;
    const c = this.sim.cell(cell.x, cell.z);
    if (c.tower) { g.selectTower(c.tower); g.audio.ui(); }
    else { g.selectCell(c); g.audio.ui(); }
  }
  end() {
    document.getElementById('demo-cursor').classList.add('hidden');
    this.hideDragGhost();
    this.game.ui.subtitle(null);
  }
}
